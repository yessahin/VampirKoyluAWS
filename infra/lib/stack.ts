import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import { WebSocketApi, WebSocketStage } from 'aws-cdk-lib/aws-apigatewayv2';
import { WebSocketLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import { S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import * as secrets from 'aws-cdk-lib/aws-secretsmanager';
import * as sfn from 'aws-cdk-lib/aws-stepfunctions';
import * as tasks from 'aws-cdk-lib/aws-stepfunctions-tasks';
import type { Construct } from 'constructs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

export class VampirKoyluStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    // ---------------------------------------------------------------- veri
    const table = new dynamodb.Table(this, 'GameTable', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
      removalPolicy: RemovalPolicy.DESTROY,
    });

    const adminSecret = new secrets.Secret(this, 'AdminKey', {
      description: 'Vampir Köylü organizatör paneli anahtarı',
      generateSecretString: { passwordLength: 12, excludePunctuation: true },
      removalPolicy: RemovalPolicy.DESTROY,
    });

    // ---------------------------------------------------------------- WebSocket API
    const api = new WebSocketApi(this, 'GameWsApi', { apiName: 'vampir-koylu-ws' });
    const stage = new WebSocketStage(this, 'ProdStage', { webSocketApi: api, stageName: 'prod', autoDeploy: true });
    const wsEndpoint = `https://${api.apiId}.execute-api.${this.region}.amazonaws.com/${stage.stageName}`;

    const timerSfnName = 'vampir-koylu-timer';
    const timerSfnArn = `arn:aws:states:${this.region}:${this.account}:stateMachine:${timerSfnName}`;

    const commonFn = {
      entry: path.join(repoRoot, 'backend/src/aws.ts'),
      projectRoot: repoRoot,
      depsLockFilePath: path.join(repoRoot, 'package-lock.json'),
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.seconds(20),
      logRetention: logs.RetentionDays.ONE_WEEK,
      bundling: { minify: true, sourceMap: true, format: OutputFormat.CJS, target: 'node22' },
      environment: {
        TABLE_NAME: table.tableName,
        WS_ENDPOINT: wsEndpoint,
        TIMER_SFN_ARN: timerSfnArn,
        ADMIN_SECRET_ARN: adminSecret.secretArn,
        NODE_OPTIONS: '--enable-source-maps',
      },
    };

    const wsFn = new NodejsFunction(this, 'WsHandler', { ...commonFn, handler: 'wsHandler' });
    const timerFn = new NodejsFunction(this, 'TimerHandler', { ...commonFn, handler: 'timerHandler' });

    const integration = new WebSocketLambdaIntegration('WsIntegration', wsFn);
    api.addRoute('$connect', { integration });
    api.addRoute('$disconnect', { integration });
    api.addRoute('$default', { integration });

    // ---------------------------------------------------------------- faz zamanlayıcı (Step Functions)
    // Girdi: { roomId, at: ISO zaman } -> o ana kadar bekle -> TimerHandler'ı çağır
    const wait = new sfn.Wait(this, 'WaitUntilPhaseEnd', { time: sfn.WaitTime.timestampPath('$.at') });
    const invoke = new tasks.LambdaInvoke(this, 'FirePhaseTimeout', {
      lambdaFunction: timerFn,
      payload: sfn.TaskInput.fromObject({ 'roomId.$': '$.roomId' }),
      payloadResponseOnly: true,
    });
    invoke.addRetry({ maxAttempts: 2, interval: Duration.seconds(1) });
    const timerSfn = new sfn.StateMachine(this, 'PhaseTimer', {
      stateMachineName: timerSfnName,
      definitionBody: sfn.DefinitionBody.fromChainable(wait.next(invoke)),
      stateMachineType: sfn.StateMachineType.STANDARD,
      timeout: Duration.hours(2),
    });

    for (const fn of [wsFn, timerFn]) {
      table.grantReadWriteData(fn);
      adminSecret.grantRead(fn);
      // Döngüsel bağımlılık olmasın diye ARN, kaynağın kendisi yerine bilinen addan kurulur
      fn.addToRolePolicy(new iam.PolicyStatement({ actions: ['states:StartExecution'], resources: [timerSfnArn] }));
      stage.grantManagementApiAccess(fn);
    }

    // ---------------------------------------------------------------- web sitesi (S3 + CloudFront)
    const siteBucket = new s3.Bucket(this, 'SiteBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const distribution = new cloudfront.Distribution(this, 'SiteCdn', {
      defaultBehavior: {
        origin: S3BucketOrigin.withOriginAccessControl(siteBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
      },
      defaultRootObject: 'index.html',
      errorResponses: [
        { httpStatus: 403, responseHttpStatus: 200, responsePagePath: '/index.html', ttl: Duration.seconds(0) },
        { httpStatus: 404, responseHttpStatus: 200, responsePagePath: '/index.html', ttl: Duration.seconds(0) },
      ],
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
    });

    // Telefonlar eski sürümü önbellekte tutmasın: tarayıcı her açılışta sunucuya sorar (değişmediyse 304, hızlı).
    // Sadece adı içeriğinden türeyen assets/* dosyaları uzun süre önbellekte kalır.
    const siteDeploy = new s3deploy.BucketDeployment(this, 'DeploySite', {
      destinationBucket: siteBucket,
      sources: [
        s3deploy.Source.asset(path.join(repoRoot, 'frontend/dist'), { exclude: ['assets/*'] }),
        s3deploy.Source.jsonData('config.json', { wsUrl: stage.url }),
      ],
      cacheControl: [s3deploy.CacheControl.noCache()],
      prune: false,
      distribution,
      distributionPaths: ['/*'],
      memoryLimit: 512,
    });
    const assetsDeploy = new s3deploy.BucketDeployment(this, 'DeployAssets', {
      destinationBucket: siteBucket,
      destinationKeyPrefix: 'assets/',
      sources: [s3deploy.Source.asset(path.join(repoRoot, 'frontend/dist/assets'))],
      cacheControl: [s3deploy.CacheControl.fromString('public, max-age=31536000, immutable')],
      prune: false,
      // Farklı bellek = ayrı yükleme fonksiyonu; ortak fonksiyonda sıralama bağımlılığı döngü yaratıyor
      memoryLimit: 1024,
    });
    // Yeni index.html, işaret ettiği JS/CSS dosyaları yüklendikten sonra yayınlansın
    siteDeploy.node.addDependency(assetsDeploy);

    new CfnOutput(this, 'SiteUrl', { value: `https://${distribution.distributionDomainName}` });
    new CfnOutput(this, 'WsUrl', { value: stage.url });
    new CfnOutput(this, 'AdminKeyCommand', {
      value: `aws secretsmanager get-secret-value --secret-id ${adminSecret.secretArn} --query SecretString --output text --region ${this.region}`,
    });
  }
}
