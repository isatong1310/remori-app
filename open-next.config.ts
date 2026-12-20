// AWSで動かすときの OpenNext の設定（2026-10-17 Claude、試し）。SSTの sst.aws.Nextjs がこれを読んで組み立てる。
// REMORIの会話は返事を少しずつ流す（NDJSON）。Lambda の応答を流す形（aws-lambda-streaming）にしないと、全部できるまで画面が止まる。
// https://opennext.js.org/aws/config/simple_example
const config = {
  default: {
    override: {
      wrapper: "aws-lambda-streaming",
    },
  },
};

export default config;
