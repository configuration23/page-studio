import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import YAML from 'yaml';
import { formSchema, type Form } from './model.js';

/**
 * Мягкая починка перед проверкой схемы: страница с устаревшим значением выбора
 * должна грузиться, а не валить весь портал. Возвращает подсказки для лога.
 */
function repair(data: unknown, file: string): string[] {
  const notes: string[] = [];
  if (!data || typeof data !== 'object') return notes;
  const elements = (data as { elements?: unknown }).elements;
  if (!Array.isArray(elements)) return notes;

  for (const element of elements) {
    if (!element || typeof element !== 'object') continue;
    const el = element as { id?: unknown; kind?: unknown; props?: Record<string, unknown> };
    if (el.kind !== 'combo' || !el.props) continue;
    const options = Array.isArray(el.props.options) ? el.props.options : [];
    const value = el.props.value;
    if (typeof value === 'string' && options.length > 0 && !options.includes(value)) {
      notes.push(
        `${basename(file)}: «${String(el.id)}» значение «${value}» не из вариантов — заменил на «${String(options[0])}»`,
      );
      el.props.value = options[0];
    }
  }
  return notes;
}

function parseForm(file: string): Form {
  const raw = readFileSync(file, 'utf8');
  let data: unknown;
  try {
    data = YAML.parse(raw);
  } catch (err) {
    throw new Error(`${basename(file)}: YAML не разобрался — ${(err as Error).message}`);
  }
  for (const note of repair(data, file)) console.warn(note);
  const parsed = formSchema.safeParse(data);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  ${i.path.join('.') || '(корень)'}: ${i.message}`)
      .join('\n');
    throw new Error(`${basename(file)}: форма не прошла схему\n${issues}`);
  }
  const expected = basename(file).replace(/\.draft\.ya?ml$/, '').replace(/\.ya?ml$/, '');
  if (parsed.data.slug !== expected) {
    throw new Error(`${basename(file)}: slug «${parsed.data.slug}» не совпадает с именем файла`);
  }
  return parsed.data;
}

export function isDraftFile(file: string): boolean {
  return /\.draft\.ya?ml$/.test(file);
}

export function loadForms(dir: string, options: { drafts?: boolean } = {}): Map<string, Form> {
  const drafts = options.drafts === true;
  const forms = new Map<string, Form>();
  const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f) && isDraftFile(f) === drafts);
  if (files.length === 0 && !drafts) throw new Error(`В ${dir} нет ни одной формы`);
  for (const file of files) {
    const form = parseForm(join(dir, file));
    forms.set(form.slug, form);
  }
  return forms;
}

export function draftFile(dir: string, slug: string): string {
  return join(dir, `${slug}.draft.yaml`);
}

export function publishedFile(dir: string, slug: string): string {
  return join(dir, `${slug}.yaml`);
}
