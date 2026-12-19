import { useRef, useState } from "preact/hooks";
import { HIGHLIGHT_PALETTE } from "../../content/highlighterCore";
import {
  BUILT_IN_TEMPLATES,
  exportTemplatesJson,
  getAllTemplates,
  importTemplatesJson,
  TEMPLATE_VARIABLES
} from "../../core/templates";
import type { ClipDestination, ClipperSettings, ClipTemplate, HighlightColor } from "../../core/types";
import { ChevronLeftIcon } from "./Icons";

interface SettingsDrawerProps {
  settings: ClipperSettings;
  onUpdateSettings: (next: ClipperSettings) => void;
  onClose: () => void;
}

const COLORS: HighlightColor[] = ["sage", "amber", "sky", "rose"];

export function SettingsDrawer({
  settings,
  onUpdateSettings,
  onClose
}: SettingsDrawerProps) {
  const allTemplates = getAllTemplates(settings.customTemplates);
  const [selectedId, setSelectedId] = useState<string>(allTemplates[0]?.id ?? "daily-capture");
  const activeTemplate = allTemplates.find((t) => t.id === selectedId) ?? BUILT_IN_TEMPLATES[0]!;

  const [editName, setEditName] = useState(activeTemplate.name);
  const [editDest, setEditDest] = useState<ClipDestination>(activeTemplate.destination);
  const [editBody, setEditBody] = useState(activeTemplate.body);
  const [feedback, setFeedback] = useState<string>();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectTemplate = (tpl: ClipTemplate) => {
    setSelectedId(tpl.id);
    setEditName(tpl.name);
    setEditDest(tpl.destination);
    setEditBody(tpl.body);
    setFeedback(undefined);
  };

  const handleSaveTemplate = () => {
    const cleanName = editName.trim();
    const cleanBody = editBody.trim();
    if (!cleanName || !cleanBody) {
      setFeedback("Enter a template name and body.");
      return;
    }

    const isBuiltIn = BUILT_IN_TEMPLATES.some((t) => t.id === selectedId);
    const id = isBuiltIn
      ? `custom-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || Date.now()}`
      : selectedId;

    const nextTemplate: ClipTemplate = {
      id,
      name: cleanName,
      destination: editDest,
      body: cleanBody,
      builtIn: false
    };

    const rest = settings.customTemplates.filter((t) => t.id !== id);
    onUpdateSettings({
      ...settings,
      customTemplates: [...rest, nextTemplate]
    });
    setSelectedId(id);
    setFeedback(`Saved "${cleanName}".`);
  };

  const handleNewTemplate = () => {
    const id = `custom-${Date.now().toString(36)}`;
    setSelectedId(id);
    setEditName("Custom Capture");
    setEditDest("today");
    setEditBody("{{title}} ({{domain}})\n\n{{#if note}}{{note}}{{/if}}\n\n{{#if tags}}{{tags}}{{/if}}");
    setFeedback(undefined);
  };

  const handleDeleteTemplate = () => {
    const rest = settings.customTemplates.filter((t) => t.id !== selectedId);
    onUpdateSettings({ ...settings, customTemplates: rest });
    selectTemplate(BUILT_IN_TEMPLATES[0]!);
    setFeedback("Removed custom template.");
  };

  const handleExport = () => {
    const json = exportTemplatesJson(settings.customTemplates);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "epizen-clipper-templates.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setFeedback("Exported custom templates JSON.");
  };

  const handleImportFile = async (e: Event) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = importTemplatesJson(text);
      const mergedMap = new Map<string, ClipTemplate>();
      for (const t of settings.customTemplates) mergedMap.set(t.id, t);
      for (const t of imported) mergedMap.set(t.id, t);
      onUpdateSettings({ ...settings, customTemplates: [...mergedMap.values()] });
      selectTemplate(imported[0]!);
      setFeedback(`Imported ${imported.length} template${imported.length === 1 ? "" : "s"}.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not import templates.");
    } finally {
      input.value = "";
    }
  };

  const isCustomSelected = settings.customTemplates.some((t) => t.id === selectedId);

  return (
    <div class="settings-drawer">
      <div class="settings-head">
        <button type="button" class="settings-back" onClick={onClose}>
          <ChevronLeftIcon />
          <span>Settings</span>
        </button>
      </div>

      <section class="settings-section">
        <h2 class="settings-section-title">Capture defaults</h2>

        <label class="setting-row">
          <span>Default destination</span>
          <select
            class="select-input"
            style={{ width: "126px" }}
            value={settings.defaultDestination}
            onChange={(e) =>
              onUpdateSettings({
                ...settings,
                defaultDestination: (e.target as HTMLSelectElement).value as ClipperSettings["defaultDestination"]
              })
            }
          >
            <option value="today">Today</option>
            <option value="auto">Auto-detect</option>
            <option value="note">Note</option>
            <option value="library">Library</option>
          </select>
        </label>

        <div class="setting-row">
          <span>Auto-suggest tags</span>
          <button
            type="button"
            role="switch"
            class="toggle-btn"
            aria-checked={settings.autoTags}
            aria-label="Auto-suggest tags"
            onClick={() => onUpdateSettings({ ...settings, autoTags: !settings.autoTags })}
          />
        </div>

        <div class="setting-row">
          <span>Video timestamp by default</span>
          <button
            type="button"
            role="switch"
            class="toggle-btn"
            aria-checked={settings.includeTimestampByDefault}
            aria-label="Include video timestamp by default"
            onClick={() =>
              onUpdateSettings({
                ...settings,
                includeTimestampByDefault: !settings.includeTimestampByDefault
              })
            }
          />
        </div>

        <label class="field-group">
          <span class="field-label">Default note folder</span>
          <input
            type="text"
            class="text-input"
            value={settings.defaultNoteFolder}
            placeholder="Vault root (e.g. Clippings)"
            onInput={(e) =>
              onUpdateSettings({
                ...settings,
                defaultNoteFolder: (e.target as HTMLInputElement).value
              })
            }
          />
        </label>

        <label class="field-group">
          <span class="field-label">Always add tags</span>
          <input
            type="text"
            class="text-input"
            value={settings.defaultTags.join(", ")}
            placeholder="inbox, clipped"
            onInput={(e) => {
              const tags = (e.target as HTMLInputElement).value
                .split(",")
                .map((s) => s.trim().replace(/^#+/, ""))
                .filter(Boolean);
              onUpdateSettings({ ...settings, defaultTags: tags });
            }}
          />
        </label>

        <div class="setting-row">
          <span>Highlight color</span>
          <div class="swatch-row">
            {COLORS.map((colorKey) => (
              <button
                key={colorKey}
                type="button"
                class={`color-swatch${settings.highlightColor === colorKey ? " is-selected" : ""}`}
                style={{ background: HIGHLIGHT_PALETTE[colorKey].swatch }}
                aria-label={HIGHLIGHT_PALETTE[colorKey].label}
                aria-pressed={settings.highlightColor === colorKey}
                onClick={() => onUpdateSettings({ ...settings, highlightColor: colorKey })}
              />
            ))}
          </div>
        </div>
      </section>

      <section class="settings-section">
        <h2 class="settings-section-title">Templates</h2>

        <div class="settings-btn-row" style={{ flexWrap: "nowrap" }}>
          <select
            class="select-input"
            style={{ flex: "1 1 auto", width: "auto", minWidth: 0 }}
            aria-label="Choose template"
            value={selectedId}
            onChange={(e) => {
              const next = allTemplates.find((t) => t.id === (e.target as HTMLSelectElement).value);
              if (next) selectTemplate(next);
            }}
          >
            {allTemplates.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name}{tpl.builtIn ? "" : " (custom)"}
              </option>
            ))}
          </select>
          <button type="button" class="btn-compact" onClick={handleNewTemplate}>
            New
          </button>
        </div>

        <div class="library-grid" style={{ gridTemplateColumns: "1fr 104px" }}>
          <label class="field-group">
            <span class="field-label">Name</span>
            <input
              type="text"
              class="text-input"
              value={editName}
              onInput={(e) => setEditName((e.target as HTMLInputElement).value)}
            />
          </label>
          <label class="field-group">
            <span class="field-label">Destination</span>
            <select
              class="select-input"
              value={editDest}
              onChange={(e) => setEditDest((e.target as HTMLSelectElement).value as ClipDestination)}
            >
              <option value="today">Today</option>
              <option value="note">Note</option>
              <option value="library">Library</option>
            </select>
          </label>
        </div>

        <label class="field-group">
          <span class="field-label">Template body</span>
          <textarea
            class="template-editor"
            value={editBody}
            onInput={(e) => setEditBody((e.target as HTMLTextAreaElement).value)}
          />
        </label>

        <div class="var-chips" aria-label="Insert template variable">
          {TEMPLATE_VARIABLES.map((varName) => (
            <button
              key={varName}
              type="button"
              class="var-chip"
              onClick={() => setEditBody((prev) => `${prev}{{${varName}}}`)}
            >
              {`{{${varName}}}`}
            </button>
          ))}
        </div>

        <div class="settings-btn-row">
          <button type="button" class="btn-compact btn-compact-accent" onClick={handleSaveTemplate}>
            Save template
          </button>
          {isCustomSelected && (
            <button type="button" class="btn-compact" onClick={handleDeleteTemplate}>
              Delete
            </button>
          )}
          <button type="button" class="btn-compact" onClick={handleExport}>
            Export JSON
          </button>
          <button
            type="button"
            class="btn-compact"
            onClick={() => fileInputRef.current?.click()}
          >
            Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            style={{ display: "none" }}
            onChange={(e) => void handleImportFile(e)}
          />
        </div>

        {feedback && <div class="handoff-note">{feedback}</div>}
      </section>

      <section class="settings-section">
        <h2 class="settings-section-title">Shortcuts</h2>
        <ul class="shortcuts-list">
          <li class="shortcut-row">
            <span>Open clipper</span>
            <kbd class="shortcut-key">⌘⇧E</kbd>
          </li>
          <li class="shortcut-row">
            <span>Toggle page highlighter</span>
            <kbd class="shortcut-key">⌥⇧H</kbd>
          </li>
          <li class="shortcut-row">
            <span>Quick-send to Today</span>
            <kbd class="shortcut-key">⌥⇧E</kbd>
          </li>
          <li class="shortcut-row">
            <span>Send active clip</span>
            <kbd class="shortcut-key">⌘↵</kbd>
          </li>
        </ul>
      </section>
    </div>
  );
}
