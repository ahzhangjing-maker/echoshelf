# 参与贡献（Contributing Guide）

感谢你关注 **EchoShelf（回声书架）**！欢迎所有开发者、设计师和听书爱好者参与贡献。

## 开发流程

1. Fork 本仓库并创建你的功能分支：
   ```bash
   git checkout -b feat/your-feature-name
   ```
2. 安装依赖并启动开发服务器：
   ```bash
   npm install
   npm run dev
   ```
3. 提交代码前，请确保类型检查、单元测试与构建全部通过：
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```
4. 提交清晰的 Commit Message（推荐遵循 [Conventional Commits](https://www.conventionalcommits.org/)，如 `feat:`、`fix:`、`docs:`）并创建 Pull Request。

## 开源合规底线

- 请勿提交受版权保护的书籍正文、音频资源或盗版抓取逻辑。
- 新增内置示例或书源仅限 Public Domain（公版）、CC 协议开放资源或自建服务端通用协议适配器（如 WebDAV / Audiobookshelf / OPDS）。
