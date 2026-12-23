import type { Entry } from "./catalog.ts";
import { english, russian, type Labels } from "./labels.ts";

import { languages } from "../../../docs/site/frontend/languages.ts";
export { languages };
export type Language = keyof typeof languages;
export function language(value: unknown): Language {
  return value === "ru" ? value : "en";
}
export const demoLabels = { en: english, ru: russian };
type Descriptions = Record<keyof Labels, [string, string]>;
const translations: Record<"ru", Descriptions> = {
  ru: {
    button: [
      "Кнопка",
      "Подпишитесь на обновления или добавьте в избранное. Каждая кнопка сообщает, нажата ли она.",
    ],
    avatars: [
      "Группа аватаров",
      "Нажмите на число рядом с аватарами, чтобы увидеть остальных участников.",
    ],
    badges: [
      "Метки статуса",
      "Цвет и короткая подпись показывают, на каком этапе находится публикация.",
    ],
    input: [
      "Текстовое поле",
      "Введите адрес электронной почты. Когда формат будет верным, рядом с адресом появится галочка.",
    ],
    segmented: [
      "Выбор вида",
      "Выберите, как показывать содержимое. Одновременно доступен только один вид.",
    ],
    switch: [
      "Переключатель",
      "Включите или отключите автообновление. Программа чтения с экрана озвучит состояние переключателя.",
    ],
    checkbox: [
      "Флажок",
      "Нажмите на флажок или подпись, чтобы отметить готовность к проверке.",
    ],
    slider: [
      "Ползунок",
      "Перетащите ползунок или нажимайте клавиши со стрелками, чтобы изменить громкость.",
    ],
    rating: [
      "Оценка звёздами",
      "Поставьте оценку от одной до пяти звёзд. У каждой кнопки есть подпись для программ чтения с экрана.",
    ],
    select: [
      "Выпадающий список",
      "Выберите роль в проекте с помощью стандартного списка браузера.",
    ],
    stepper: [
      "Счётчик",
      "Выберите количество от нуля до десяти. На границах диапазона соответствующая кнопка отключается.",
    ],
    progress: [
      "Кольцо прогресса",
      "Кольцо SVG показывает долю выполненной работы. В центре видно точное значение в процентах.",
    ],
    tasks: [
      "Список задач",
      "Отметьте задачу выполненной. Счётчик и кольцо прогресса обновятся вместе.",
    ],
    activity: [
      "График посещаемости",
      "Сравните просмотры за неделю и за 30 дней. При смене периода обновятся график и итоговое число просмотров.",
    ],
    team: [
      "Доступ для команды",
      "Измените роль участника. Каждая строка хранит выбранную роль по идентификатору участника.",
    ],
    preferences: [
      "Настройки уведомлений",
      "Выключите и снова включите звук. Ползунок сохранит прежнюю громкость.",
    ],
    feedback: [
      "Форма отзыва",
      "Поставьте оценку, оставьте комментарий и измените ответ. Отзыв хранится в памяти до перезагрузки страницы.",
    ],
    dashboard: [
      "Панель проекта",
      "Посмотрите состав команды, сравните просмотры и завершите подготовку к выпуску на одном экране.",
    ],
    settings: [
      "Настройки рабочего пространства",
      "Переключайтесь между участниками, уведомлениями и отзывами. Изменения в каждом разделе сохраняются при переходе.",
    ],
  },
};
export function describe(entry: Entry, lang: Language) {
  if (lang === "en")
    return { title: entry.title, description: entry.description };
  const [title, description] = translations[lang][entry.slug];
  return { title, description };
}
const en = {
  home: "Pavlus home",
  guides: "Guides",
  docs: "Docs",
  kit: "UI kit",
  language: "Language",
  intro: "Try live components and copy the Pavlus source.",
  sections: "UI kit sections",
  elements: {
    title: "Elements",
    back: "All elements",
    placeholder: "Search elements",
    empty: "No matching elements",
  },
  blocks: {
    title: "Blocks",
    back: "All blocks",
    placeholder: "Search blocks",
    empty: "No matching blocks",
  },
  templates: {
    title: "Templates",
    back: "All templates",
    placeholder: "Search templates",
    empty: "No matching templates",
  },
  clear: "Clear search",
  preview: "Live preview",
  reset: "Reset",
  code: "Code",
  source: "Source",
  download: "Download ZIP",
  instructions:
    "Copy one file or unzip all {count} files into a Pavlus project. The included main.ts mounts this example in #app.",
  files: "Source files",
  related: "Related files",
  copy: "Copy",
  copied: "Copied",
  manual: "Select to copy",
  missing: "Page not found",
  moved: "This example has moved",
  browse: "Browse the new elements",
};
export const copy: Record<Language, typeof en> = {
  en,
  ru: {
    home: "Главная Pavlus",
    guides: "Уроки",
    docs: "Документация",
    kit: "UI-кит",
    language: "Язык",
    intro: "Попробуйте компоненты в действии и скопируйте код на Pavlus.",
    sections: "Разделы UI-кита",
    elements: {
      title: "Элементы",
      back: "Все элементы",
      placeholder: "Поиск элементов",
      empty: "Элементы не найдены",
    },
    blocks: {
      title: "Блоки",
      back: "Все блоки",
      placeholder: "Поиск блоков",
      empty: "Блоки не найдены",
    },
    templates: {
      title: "Шаблоны",
      back: "Все шаблоны",
      placeholder: "Поиск шаблонов",
      empty: "Шаблоны не найдены",
    },
    clear: "Очистить поиск",
    preview: "Пример",
    reset: "Сбросить",
    code: "Код",
    source: "Исходный код",
    download: "Скачать ZIP",
    instructions:
      "Скопируйте отдельный файл или распакуйте архив в проект Pavlus. В архиве {count} файлов. Файл main.ts выводит пример в элементе #app.",
    files: "Исходные файлы",
    related: "Связанные файлы",
    copy: "Копировать",
    copied: "Скопировано",
    manual: "Выделите текст",
    missing: "Страница не найдена",
    moved: "Пример переехал",
    browse: "Посмотреть новые элементы",
  },
};
