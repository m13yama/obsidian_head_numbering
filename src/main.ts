import { MarkdownView, Notice, Plugin, PluginSettingTab, Setting } from "obsidian";
import type { App, TFile } from "obsidian";

import {
  DEFAULT_SETTINGS,
  getConfiguredStartLevel,
  transformHeadingNumbers,
} from "./headingNumbering";
import type { Frontmatter, HeadingLevel, HeadingNumberWriterSettings, TransformMode } from "./headingNumbering";

const HEADING_LEVEL_OPTIONS: Array<[HeadingLevel, string]> = [
  [1, "#"],
  [2, "##"],
  [3, "###"],
  [4, "####"],
  [5, "#####"],
  [6, "######"],
];

class HeadingNumberWriterSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    private readonly plugin: HeadingNumberWriterPlugin,
  ) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Heading Number Writer" });

    new Setting(containerEl)
      .setName("Default start level")
      .setDesc("The first heading level to number when the note has no headingNumberStart property.")
      .addDropdown((dropdown) => {
        for (const [value, label] of HEADING_LEVEL_OPTIONS) {
          dropdown.addOption(String(value), label);
        }

        dropdown.setValue(String(this.plugin.settings.defaultStartLevel)).onChange(async (value) => {
          this.plugin.settings.defaultStartLevel = Number(value) as HeadingLevel;
          await this.plugin.saveSettings();
        });
      });
  }
}

export default class HeadingNumberWriterPlugin extends Plugin {
  settings: HeadingNumberWriterSettings = { ...DEFAULT_SETTINGS };

  async onload(): Promise<void> {
    await this.loadSettings();

    this.addRibbonIcon("list-ordered", "Write heading numbers", () => {
      void this.writeNumbers();
    });

    this.addCommand({
      id: "write-heading-numbers",
      name: "Write heading numbers to current file",
      callback: () => {
        void this.writeNumbers();
      },
    });

    this.addCommand({
      id: "clear-heading-numbers",
      name: "Clear heading numbers from current file",
      callback: () => {
        void this.clearNumbers();
      },
    });

    this.addSettingTab(new HeadingNumberWriterSettingTab(this.app, this));
  }

  async loadSettings(): Promise<void> {
    const loadedSettings = (await this.loadData()) as Partial<HeadingNumberWriterSettings> | null;
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...loadedSettings,
    };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  private getActiveMarkdownView(): MarkdownView | null {
    return this.app.workspace.getActiveViewOfType(MarkdownView);
  }

  private getFrontmatter(file: TFile): Frontmatter {
    return (this.app.metadataCache.getFileCache(file)?.frontmatter ?? {}) as Frontmatter;
  }

  private async writeNumbers(): Promise<void> {
    await this.transformActiveFile("write");
  }

  private async clearNumbers(): Promise<void> {
    await this.transformActiveFile("clear");
  }

  private async transformActiveFile(mode: TransformMode): Promise<void> {
    const view = this.getActiveMarkdownView();
    const file = view?.file;

    if (!view || !file || file.extension !== "md") {
      new Notice("Open a Markdown file first.");
      return;
    }

    const frontmatter = this.getFrontmatter(file);
    const startLevel = getConfiguredStartLevel(this.settings, frontmatter);
    const editor = view.editor;
    const cursor = editor.getCursor();
    const source = editor.getValue();
    const result = transformHeadingNumbers(source, startLevel, frontmatter, mode);

    if (result.content === source) {
      new Notice(mode === "write" ? "Heading numbers are already up to date." : "No heading numbers found.");
      return;
    }

    editor.setValue(result.content);

    const lastLine = Math.max(0, editor.lineCount() - 1);
    editor.setCursor({
      line: Math.min(cursor.line, lastLine),
      ch: cursor.ch,
    });

    if (mode === "write") {
      new Notice(`Wrote numbers to ${result.numberedHeadings} headings.`);
    } else {
      new Notice(`Cleared heading numbers from ${result.changedLines} headings.`);
    }
  }
}
