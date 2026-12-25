# EchoShelf 书源插件开发指南（BookSourceProvider）

EchoShelf 采用解耦的插件化书源架构。你可以无需改动播放器或 UI 逻辑，仅实现一个 `BookSourceProvider` 类即可为客户端接入新的合法内容源（例如 **Audiobookshelf**、**WebDAV**、**Alist**、**OPDS** 或其他公版开放目录）。

## 1. 接口定义

接口位于 `src/sources/types.ts`：

```ts
export interface BookSourceProvider {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly homepage?: string;
  readonly licenseNote: string;
  readonly capabilities: SourceCapability[];

  getFeatured(): Promise<CatalogBookItem[]>;
  search(query: string): Promise<CatalogBookItem[]>;
  resolveBook(item: CatalogBookItem): Promise<Book>;
}
```

## 2. 编写一个自定义书源示例

在 `src/sources/` 下新建 `myServerProvider.ts`：

```ts
import type { Book } from '../types/book';
import type { BookSourceProvider, CatalogBookItem } from './types';
import { generateId, pickCoverPalette } from '../utils/format';

export class MyOpenLibraryProvider implements BookSourceProvider {
  readonly id = 'my-open-library';
  readonly name = '我的自建有声书库';
  readonly description = '连接到自建 Audiobookshelf / WebDAV 服务';
  readonly licenseNote = '个人自建私有媒体库';
  readonly capabilities = ['featured', 'search', 'audio'] as const;

  async getFeatured(): Promise<CatalogBookItem[]> {
    // 返回精选目录项
    return [];
  }

  async search(query: string): Promise<CatalogBookItem[]> {
    // 根据关键词检索
    return [];
  }

  async resolveBook(item: CatalogBookItem): Promise<Book> {
    // 解析章节 audioUrl 和/或 textContent，构造 Book 返回
    return {
      id: generateId('custom'),
      title: item.title,
      author: item.author,
      description: item.description,
      language: item.language,
      tags: item.tags,
      sourceKind: 'custom-provider',
      sourceId: this.id,
      coverUrl: item.coverUrl,
      coverPalette: pickCoverPalette(item.title),
      chapters: [],
      totalDurationSec: 0,
      isFavorite: false,
      addedAt: Date.now(),
      progress: {
        chapterIndex: 0,
        positionSec: 0,
        sentenceIndex: 0,
        mode: 'audio',
        completedChapters: [],
        percent: 0,
      },
    };
  }
}
```

## 3. 注册书源

在 `src/sources/registry.ts` 中注册你的插件：

```ts
import { MyOpenLibraryProvider } from './myServerProvider';

sourceRegistry.register(new MyOpenLibraryProvider());
```

刷新页面后，你的书源就会自动出现在「公版书库 / 发现」以及「导入 / 书源」的已注册插件列表中！

## 4. 合规要求

向 EchoShelf 官方主仓库提交书源 PR 时，请务必遵守以下原则：
1. 仅支持**公版开放内容**、**用户自建合法私有服务（如 Audiobookshelf / WebDAV / NAS）**或**开放协议（RSS / OPDS）**。
2. 禁止提交任何抓取盗版/受版权保护音频或小说的爬虫书源。
