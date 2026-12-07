import { App } from 'aws-cdk-lib';
import { VampirKoyluStack } from '../lib/stack';

const app = new App();
new VampirKoyluStack(app, 'VampirKoyluStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION ?? 'eu-central-1',
  },
});
