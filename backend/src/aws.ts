/**
 * AWS Lambda giriş noktaları.
 *  - wsHandler:    API Gateway WebSocket ($connect, $disconnect, $default)
 *  - timerHandler: Step Functions zamanlayıcısından gelen faz bitişi
 */
import {
  ApiGatewayManagementApiClient,
  GoneException,
  PostToConnectionCommand,
} from '@aws-sdk/client-apigatewaymanagementapi';
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn';
import type { APIGatewayProxyWebsocketEventV2 } from 'aws-lambda';
import { App } from './app';
import { DynamoStore } from './dynamo';

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} tanımlı değil`);
  return v;
};

let app: App | null = null;
let adminKeyCache: string | null = null;

function getApp(): App {
  if (app) return app;
  const api = new ApiGatewayManagementApiClient({ endpoint: env('WS_ENDPOINT') });
  const sfn = new SFNClient({});
  const secrets = new SecretsManagerClient({});
  app = new App(
    new DynamoStore(env('TABLE_NAME')),
    {
      async send(connId, msg) {
        try {
          await api.send(new PostToConnectionCommand({ ConnectionId: connId, Data: JSON.stringify(msg) }));
          return true;
        } catch (e) {
          if (e instanceof GoneException || (e as Error).name === 'GoneException') return false;
          console.error('postToConnection', connId, e);
          return true;
        }
      },
    },
    {
      async schedule(roomId, at) {
        await sfn.send(
          new StartExecutionCommand({
            stateMachineArn: env('TIMER_SFN_ARN'),
            input: JSON.stringify({ roomId, at: new Date(at).toISOString() }),
          }),
        );
      },
    },
    {
      async adminKey() {
        if (!adminKeyCache) {
          const r = await secrets.send(new GetSecretValueCommand({ SecretId: env('ADMIN_SECRET_ARN') }));
          adminKeyCache = r.SecretString ?? '';
        }
        return adminKeyCache;
      },
    },
  );
  return app;
}

export async function wsHandler(event: APIGatewayProxyWebsocketEventV2) {
  const { routeKey, connectionId } = event.requestContext;
  const a = getApp();
  if (routeKey === '$connect') await a.onConnect(connectionId);
  else if (routeKey === '$disconnect') await a.onDisconnect(connectionId);
  else await a.onMessage(connectionId, event.body ?? '');
  return { statusCode: 200 };
}

export async function timerHandler(event: { roomId: string }) {
  await getApp().onTimer(event.roomId);
  return { ok: true };
}
