import type { Entry } from "./catalog.ts";
import { english, russian, spanish, type Labels } from "./labels.ts";

export const languages = { en: "English", ru: "Русский", es: "Español" };
export type Language = keyof typeof languages;
export function language(value: unknown): Language {
  return value === "es" || value === "ru" ? value : "en";
}
export const demoLabels = { en: english, ru: russian, es: spanish };
type Descriptions = Record<keyof Labels, [string, string]>;
const translations: Record<"ru" | "es", Descriptions> = {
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
  es: {
    button: [
      "Botón",
      "Sigue las novedades o marca un favorito. Cada botón indica si está pulsado.",
    ],
    avatars: [
      "Grupo de avatares",
      "Pulsa el número junto a los avatares para ver al resto del equipo.",
    ],
    badges: [
      "Etiquetas de estado",
      "El color y una etiqueta breve indican el estado de la publicación.",
    ],
    input: [
      "Campo de texto",
      "Escribe una dirección de correo electrónico. Aparecerá una marca cuando el formato sea válido.",
    ],
    segmented: [
      "Control segmentado",
      "Elige cómo presentar el contenido. Solo se puede activar una vista a la vez.",
    ],
    switch: [
      "Interruptor",
      "Activa o desactiva las actualizaciones en vivo. Los lectores de pantalla anuncian el estado del interruptor.",
    ],
    checkbox: [
      "Casilla de verificación",
      "Marca la casilla o pulsa la etiqueta para indicar que la tarea está lista para revisar.",
    ],
    slider: [
      "Control deslizante",
      "Arrastra el control o usa las flechas del teclado para ajustar el volumen.",
    ],
    rating: [
      "Valoración por estrellas",
      "Elige de una a cinco estrellas. Cada botón tiene una etiqueta para lectores de pantalla.",
    ],
    select: [
      "Lista desplegable",
      "Elige un rol en el proyecto con el selector nativo del navegador.",
    ],
    stepper: [
      "Contador",
      "Selecciona una cantidad entre cero y diez. Al llegar a un límite, se desactiva el botón correspondiente.",
    ],
    progress: [
      "Anillo de progreso",
      "El anillo SVG indica el progreso y muestra el porcentaje exacto en el centro.",
    ],
    tasks: [
      "Lista de tareas",
      "Marca una tarea como completada para actualizar el contador y el anillo de progreso a la vez.",
    ],
    activity: [
      "Gráfico de actividad",
      "Compara las visitas de los últimos 7 y 30 días. El total y el gráfico cambian al seleccionar otro periodo.",
    ],
    team: [
      "Acceso del equipo",
      "Cambia el rol de una persona. Cada fila usa el identificador del miembro para guardar su selección.",
    ],
    preferences: [
      "Ajustes de notificaciones",
      "Desactiva el sonido y vuelve a activarlo. El control recuerda el volumen anterior.",
    ],
    feedback: [
      "Formulario de opinión",
      "Puntúa tu experiencia, deja un comentario y edita tu respuesta. Los datos se guardan en memoria hasta que recargues la página.",
    ],
    dashboard: [
      "Panel del proyecto",
      "Consulta el equipo, compara las visitas y completa las tareas del lanzamiento en una sola pantalla.",
    ],
    settings: [
      "Configuración del espacio",
      "Cambia entre miembros, notificaciones y opiniones. Cada sección conserva los cambios al pasar a otra.",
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
  es: {
    home: "Inicio de Pavlus",
    guides: "Guías",
    docs: "Documentación",
    kit: "Kit de UI",
    language: "Idioma",
    intro: "Prueba los componentes y copia el código de Pavlus.",
    sections: "Secciones del kit de UI",
    elements: {
      title: "Elementos",
      back: "Todos los elementos",
      placeholder: "Buscar elementos",
      empty: "No se encontraron elementos",
    },
    blocks: {
      title: "Bloques",
      back: "Todos los bloques",
      placeholder: "Buscar bloques",
      empty: "No se encontraron bloques",
    },
    templates: {
      title: "Plantillas",
      back: "Todas las plantillas",
      placeholder: "Buscar plantillas",
      empty: "No se encontraron plantillas",
    },
    clear: "Borrar búsqueda",
    preview: "Vista previa",
    reset: "Restablecer",
    code: "Código",
    source: "Código fuente",
    download: "Descargar ZIP",
    instructions:
      "Copia un archivo o descomprime los {count} archivos en un proyecto de Pavlus. El archivo main.ts monta el ejemplo en #app.",
    files: "Archivos fuente",
    related: "Archivos relacionados",
    copy: "Copiar",
    copied: "Copiado",
    manual: "Selecciona el texto",
    missing: "Página no encontrada",
    moved: "Este ejemplo se ha movido",
    browse: "Ver los nuevos elementos",
  },
};
