#!/usr/bin/env node
/**
 * Разовая чистка старого хранилища картинок портала после перехода на картинки
 * с бэкенда. Удаляет data/generations и сбрасывает в data/state значения { imageId }.
 *
 *   node scripts/cleanup-legacy-images.mjs          — примерка, ничего не меняет
 *   node scripts/cleanup-legacy-images.mjs --yes    — применить
 *
 * ДО применения сделайте и проверьте резервную копию data/generations и data/state.
 */
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dataDir = process.env.DATA_DIR ?? 'data';
const apply = process.argv.includes('--yes');
const stateDir = join(dataDir, 'state');
const generations = join(dataDir, 'generations');

let statesChanged = 0;
let valuesCleared = 0;
let galleryRefsDropped = 0;
const changedFiles = [];

if (existsSync(stateDir)) {
  for (const name of readdirSync(stateDir).filter((item) => item.endsWith('.json'))) {
    const file = join(stateDir, name);
    let data;
    try {
      data = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    } catch {
      continue; // битый файл — не трогаем
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
    let dirty = false;
    for (const [key, value] of Object.entries(data)) {
      if (key === '__ui') continue;
      if (!value || typeof value !== 'object') continue;
      if (!Array.isArray(value) && 'imageId' in value && !('url' in value)) {
        data[key] = null;
        valuesCleared += 1;
        dirty = true;
      }
      if (Array.isArray(value)) {
        const kept = value.filter(
          (item) => !(item && typeof item === 'object' && 'imageId' in item && !('url' in item)),
        );
        if (kept.length !== value.length) {
          data[key] = kept;
          galleryRefsDropped += value.length - kept.length;
          dirty = true;
        }
      }
    }
    if (dirty) {
      statesChanged += 1;
      changedFiles.push(name);
      if (apply) writeFileSync(file, JSON.stringify(data), 'utf8');
    }
  }
}

let files = 0;
let bytes = 0;
if (existsSync(generations)) {
  for (const name of readdirSync(generations)) {
    const stat = statSync(join(generations, name));
    if (stat.isFile()) {
      files += 1;
      bytes += stat.size;
    }
  }
}

console.log(`каталог данных: ${dataDir}`);
console.log(
  `состояний с устаревшими ссылками: ${statesChanged}; значений картинок: ${valuesCleared}; ссылок в галереях: ${galleryRefsDropped}`,
);
console.log(`хранилище картинок: файлов ${files}, ${(bytes / 1024 / 1024).toFixed(1)} МБ`);

if (!apply) {
  if (changedFiles.length) console.log(`файлы состояния: ${changedFiles.join(', ')}`);
  console.log('примерка: ничего не изменено. Для применения запустите тот же скрипт с --yes');
  process.exit(0);
}

if (existsSync(generations)) rmSync(generations, { recursive: true, force: true });
console.log('готово: старые ссылки сброшены, хранилище картинок удалено');
