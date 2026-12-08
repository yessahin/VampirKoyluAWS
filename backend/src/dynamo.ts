import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
} from '@aws-sdk/lib-dynamodb';
import type { GameResult, Room } from '@vk/shared';
import type { AvatarClaim, ConfigRec, ConnRec, PlayerRec, Store } from './ports';

const DAY = 24 * 3600;
const ttl = (days: number) => Math.floor(Date.now() / 1000) + days * DAY;

/**
 * Tek tablo tasarımı (pk + sk):
 *  P#<id>  oyuncu   | R#<id> masa (version ile iyimser kilit) | C#<id> bağlantı
 *  A#<avatar> karakter sahipliği (koşullu yazımla tekil)
 *  L#<oyuncu> son görülme anı   | N#<küçük harf isim> isim sahipliği (koşullu yazımla tekil)
 *  CONFIG  ayarlar  | RESULT / <zaman>#<masa>#<oyun> istatistik
 * Masa ve bağlantı listeleri küçük (<100) olduğu için tutarlı Scan kullanılır.
 */
export class DynamoStore implements Store {
  private db: DynamoDBDocumentClient;
  constructor(private table: string) {
    this.db = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  private async get<T>(pk: string, sk = '-'): Promise<T | null> {
    const r = await this.db.send(new GetCommand({ TableName: this.table, Key: { pk, sk }, ConsistentRead: true }));
    return r.Item ? (JSON.parse(r.Item.data) as T) : null;
  }

  private async put(pk: string, t: string, data: unknown, extra: Record<string, unknown> = {}, sk = '-') {
    await this.db.send(new PutCommand({ TableName: this.table, Item: { pk, sk, t, data: JSON.stringify(data), ...extra } }));
  }

  private async scanType<T>(t: string): Promise<T[]> {
    const out: T[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const r = await this.db.send(
        new ScanCommand({
          TableName: this.table,
          FilterExpression: '#t = :t',
          ExpressionAttributeNames: { '#t': 't' },
          ExpressionAttributeValues: { ':t': t },
          ConsistentRead: true,
          ExclusiveStartKey: start,
        }),
      );
      for (const i of r.Items ?? []) out.push(JSON.parse(i.data));
      start = r.LastEvaluatedKey;
    } while (start);
    return out;
  }

  getPlayer(id: string) {
    return this.get<PlayerRec>(`P#${id}`);
  }
  putPlayer(p: PlayerRec) {
    return this.put(`P#${p.id}`, 'PLAYER', p, { ttl: ttl(3) });
  }
  getLastSeen(pid: string) {
    return this.get<number>(`L#${pid}`);
  }
  setLastSeen(pid: string, at: number) {
    return this.put(`L#${pid}`, 'SEEN', at, { ttl: ttl(3) });
  }

  getRoom(id: string) {
    return this.get<Room>(`R#${id}`);
  }
  listRooms() {
    return this.scanType<Room>('ROOM');
  }
  async putRoomIfVersion(room: Room, expectedVersion: number) {
    try {
      await this.db.send(
        new PutCommand({
          TableName: this.table,
          Item: { pk: `R#${room.id}`, sk: '-', t: 'ROOM', data: JSON.stringify(room), version: room.version, ttl: ttl(7) },
          ...(expectedVersion === -1
            ? { ConditionExpression: 'attribute_not_exists(pk)' }
            : { ConditionExpression: 'version = :v', ExpressionAttributeValues: { ':v': expectedVersion } }),
        }),
      );
      return true;
    } catch (e) {
      if ((e as Error).name === 'ConditionalCheckFailedException') return false;
      throw e;
    }
  }
  async deleteRoom(id: string) {
    await this.db.send(new DeleteCommand({ TableName: this.table, Key: { pk: `R#${id}`, sk: '-' } }));
  }

  getConn(id: string) {
    return this.get<ConnRec>(`C#${id}`);
  }
  putConn(c: ConnRec) {
    return this.put(`C#${c.id}`, 'CONN', c, { ttl: ttl(1) });
  }
  async deleteConn(id: string) {
    await this.db.send(new DeleteCommand({ TableName: this.table, Key: { pk: `C#${id}`, sk: '-' } }));
  }
  listConns() {
    return this.scanType<ConnRec>('CONN');
  }

  async claimName(key: string, pid: string) {
    try {
      await this.db.send(
        new PutCommand({
          TableName: this.table,
          Item: { pk: `N#${key}`, sk: '-', t: 'NAME', pid, ttl: ttl(3) },
          ConditionExpression: 'attribute_not_exists(pk) OR pid = :pid',
          ExpressionAttributeValues: { ':pid': pid },
        }),
      );
      return true;
    } catch (e) {
      if ((e as Error).name === 'ConditionalCheckFailedException') return false;
      throw e;
    }
  }

  async claimAvatar(c: AvatarClaim) {
    try {
      await this.db.send(
        new PutCommand({
          TableName: this.table,
          Item: { pk: `A#${c.avatar}`, sk: '-', t: 'AVATAR', pid: c.pid, data: JSON.stringify(c), ttl: ttl(3) },
          ConditionExpression: 'attribute_not_exists(pk) OR pid = :pid',
          ExpressionAttributeValues: { ':pid': c.pid },
        }),
      );
      return true;
    } catch (e) {
      if ((e as Error).name === 'ConditionalCheckFailedException') return false;
      throw e;
    }
  }
  async releaseAvatar(avatar: string, pid: string) {
    try {
      await this.db.send(
        new DeleteCommand({
          TableName: this.table,
          Key: { pk: `A#${avatar}`, sk: '-' },
          ConditionExpression: 'pid = :pid',
          ExpressionAttributeValues: { ':pid': pid },
        }),
      );
    } catch (e) {
      if ((e as Error).name !== 'ConditionalCheckFailedException') throw e;
    }
  }
  listAvatarClaims() {
    return this.scanType<AvatarClaim>('AVATAR');
  }

  getConfig() {
    return this.get<ConfigRec>('CONFIG');
  }
  putConfig(c: ConfigRec) {
    return this.put('CONFIG', 'CONFIG', c);
  }

  addResult(r: GameResult) {
    return this.put('RESULT', 'RESULT', r, { ttl: ttl(30) }, `${r.endedAt}#${r.roomId}#${r.gameNo}`);
  }
  async listResults() {
    const out: GameResult[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const r = await this.db.send(
        new QueryCommand({
          TableName: this.table,
          KeyConditionExpression: 'pk = :pk',
          ExpressionAttributeValues: { ':pk': 'RESULT' },
          ExclusiveStartKey: start,
        }),
      );
      for (const i of r.Items ?? []) out.push(JSON.parse(i.data));
      start = r.LastEvaluatedKey;
    } while (start);
    return out;
  }

  /** Etkinliği sıfırla: oyuncular, masalar, sonuçlar silinir; bağlantılar boşa çıkarılır */
  async clearAll() {
    const keys: { pk: string; sk: string }[] = [];
    const conns: ConnRec[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const r = await this.db.send(new ScanCommand({ TableName: this.table, ConsistentRead: true, ExclusiveStartKey: start }));
      for (const i of r.Items ?? []) {
        if (i.t === 'CONN') conns.push(JSON.parse(i.data));
        else if (i.t !== 'CONFIG') keys.push({ pk: i.pk, sk: i.sk });
      }
      start = r.LastEvaluatedKey;
    } while (start);
    for (let i = 0; i < keys.length; i += 25) {
      await this.db.send(
        new BatchWriteCommand({
          RequestItems: { [this.table]: keys.slice(i, i + 25).map((Key) => ({ DeleteRequest: { Key } })) },
        }),
      );
    }
    for (const c of conns) await this.putConn({ ...c, playerId: null, roomId: null });
  }
}
