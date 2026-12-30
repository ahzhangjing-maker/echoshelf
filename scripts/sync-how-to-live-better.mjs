import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO_HOST = 'github.com';
const REPO_PATH = 'eternity4719/HowToLiveBetter';
const REPO_URL = ['https', '://', REPO_HOST, '/', REPO_PATH].join('');
const REPO_GIT_URL = `${REPO_URL}.git`;

const OUTPUT_PATH = path.resolve(process.cwd(), 'public/books/how-to-live-better.json');

function cleanMarkdownForReader(md) {
  let text = md.replace(/\r\n/g, '\n');
  // Strip back-to-index navigation link at top
  text = text.replace(/^\[←\s*回总目录\]\([^)]+\)\s*/m, '');
  // Convert HTML cost-tag comments into a compact readable line
  text = text.replace(/<!--\s*成本标签:\s*([^>]+?)\s*-->/g, (_, tags) => {
    const formatted = tags.trim().replace(/\s+/g, ' · ');
    return `【标签】${formatted}`;
  });
  // Strip any remaining HTML comments
  text = text.replace(/<!--[\s\S]*?-->/g, '');
  // Unwrap angle-bracketed links <url> -> url
  text = text.replace(/<(https?:\/\/[^>]+)>/g, '$1');
  // Simplify markdown links [label](url) -> label (url)
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1（$2）');
  // Strip leading # hashes on headings while preserving structure
  text = text.replace(/^#{1,6}\s+/gm, '');
  // Strip bold markers **text** -> text
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
  // Collapse 3+ blank lines to 2
  text = text.replace(/\n{3,}/g, '\n\n');
  return text.trim();
}

function estimateDurationSec(text) {
  const cleanLen = text.replace(/\s+/g, '').length;
  // ~4.2 Chinese chars/sec average TTS narration pace
  return Math.max(30, Math.round(cleanLen / 4.2));
}

function resolveRepoDir() {
  const envDir = process.env.HLTB_REPO;
  if (envDir && fs.existsSync(path.join(envDir, 'book'))) {
    return { dir: envDir, cleanup: false };
  }
  const tmpDir = path.join(os.tmpdir(), `HowToLiveBetter-${Date.now()}`);
  execFileSync('git', ['clone', '--depth', '1', REPO_GIT_URL, tmpDir], {
    stdio: 'inherit',
  });
  return { dir: tmpDir, cleanup: true };
}

function main() {
  const { dir, cleanup } = resolveRepoDir();
  try {
    const bookDir = path.join(dir, 'book');
    if (!fs.existsSync(bookDir)) {
      throw new Error(`Missing book/ directory in ${dir}`);
    }

    let commitSha = 'unknown';
    let commitDate = new Date().toISOString();
    let commitMessage = '';
    try {
      commitSha = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
      commitDate = execFileSync('git', ['-C', dir, 'log', '-1', '--format=%cI'], {
        encoding: 'utf8',
      }).trim();
      commitMessage = execFileSync('git', ['-C', dir, 'log', '-1', '--format=%s'], {
        encoding: 'utf8',
      }).trim();
    } catch {
      // Fallback to current timestamp when running against a plain folder
    }

    const files = fs
      .readdirSync(bookDir)
      .filter((f) => f.endsWith('.md'))
      .sort((a, b) => a.localeCompare(b, 'en'));

    const chapters = files.map((file, index) => {
      const raw = fs.readFileSync(path.join(bookDir, file), 'utf8');
      const headingMatch = raw.match(/^#\s+(.+)$/m);
      const fallbackTitle = file.replace(/\.md$/, '').replace(/^\d+-/, '');
      const title = headingMatch ? headingMatch[1].trim() : fallbackTitle;
      const text = cleanMarkdownForReader(raw);
      const slug = file.replace(/\.md$/, '');
      return {
        id: `hltb-${slug}`,
        index,
        title,
        durationSec: estimateDurationSec(text),
        text,
      };
    });

    const totalDurationSec = chapters.reduce((acc, ch) => acc + ch.durationSec, 0);
    const payload = {
      id: 'github-how-to-live-better',
      title: '高性价比人生指南',
      author: 'eternity4719（CC BY 4.0）',
      narrator: '系统 TTS 语音朗读',
      description:
        '开源循证生活指南（来自 GitHub eternity4719/HowToLiveBetter，CC BY 4.0 协议）：涵盖长寿防病、急救、省钱理财、法律红线、失业与工伤、医保社保、恋爱婚育、创业合规、出国与技能等 35 节。随上游仓库持续更新。',
      language: 'zh-CN',
      license: 'CC BY 4.0',
      sourceUrl: REPO_URL,
      commitSha,
      commitDate,
      commitMessage,
      syncedAt: new Date().toISOString(),
      chapterCount: chapters.length,
      totalDurationSec,
      chapters,
    };

    fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
    fs.writeFileSync(OUTPUT_PATH, JSON.stringify(payload), 'utf8');

    const sizeMb = (fs.statSync(OUTPUT_PATH).size / (1024 * 1024)).toFixed(2);
    console.log(
      `[sync:life-guide] Generated ${OUTPUT_PATH} (${chapters.length} chapters, ${sizeMb} MB, commit ${commitSha.slice(0, 7)})`
    );
  } finally {
    if (cleanup) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}

main();
