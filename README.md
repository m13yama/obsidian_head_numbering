# Heading Number Writer

Obsidian の Markdown 見出しに、現在の文書構造に沿った番号を直接書き込むプラグインです。

## Commands

- `Write heading numbers to current file`: 現在の Markdown ファイルの見出しへ番号を書き込みます。
- `Clear heading numbers from current file`: 現在の Markdown ファイルから、このプラグインが扱う形式の番号を削除します。

左リボンの ordered list アイコンからも書き込みを実行できます。

## Numbering Rules

- YAML frontmatter と fenced code block の中は変更しません。
- 既存の番号は一度取り除いてから再計算します。
- `1.`、`1.1`、`1.1.1` の形式で番号を付けます。
- 途中の親見出しが存在しない子見出しは番号付けしません。
- ATX closing sequence (`## Title ##`) は維持します。

## Settings And Frontmatter

デフォルトでは `##` から番号付けします。開始レベルはプラグイン設定の `Default start level` で変更できます。

ノート単位では frontmatter で上書きできます。

```yaml
---
headingNumberStart: 2
---
```

またはネストした設定も使えます。

```yaml
---
headingNumbering:
  startLevel: 2
---
```

既存の cssclass 互換設定もサポートしています。

```yaml
---
cssclasses:
  - numbered-headings-from-h2
---
```

`numbered-headings-from-h2` は `##` から、`numbered-headings` は `#` から番号付けします。

## Skipping Headings

見出し本文に次のマーカーを入れると、その見出しだけ番号を付けません。子見出しのカウントには残ります。

```markdown
## Appendix <!-- no-number-only -->
## Appendix {.no-number-only}
```

次のマーカーは、その見出しと配下の見出しを次の同階層以上の見出しまで番号付け対象から外します。

```markdown
## Draft <!-- no-number-section -->
## Draft {.no-number}
```

frontmatter で見出し名や正規表現によるスキップも指定できます。

```yaml
---
headingNumbering:
  skipOnly:
    - Appendix
  skipSection:
    - "/^Draft/"
---
```

## Development

```bash
npm install
npm run build
npm test
```

`npm run build` は Obsidian が読み込む `main.js` を生成します。
