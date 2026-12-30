/**
 * Уникальные SVG-иконки с цветовой кодировкой для всех предметов, инструментов
 * и экипировки WILD // Выживание (v1.9.0 Beta).
 */

const RESOURCE_ICONS = {
  // === ЛИЧИНКИ И ЧЕРВИ ===
  'Личинка': `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M16 6.5c-4.5-.8-8.5 2-9 6.2-.4 3.4 2 5.8 5.4 5.8 2.1 0 3.6-1 4.1-2.4" stroke="#e8dfb8" stroke-width="4.2"/>
    <path d="M16 6.5c-4.5-.8-8.5 2-9 6.2-.4 3.4 2 5.8 5.4 5.8 2.1 0 3.6-1 4.1-2.4" stroke="#b5a574" stroke-width="1.1"/>
    <path d="M10.2 8.2l1.2 1.8M7.8 11.8l2 .5M9.5 16l1.5-1.5" stroke="#8f7e50" stroke-width="1.2"/>
    <circle cx="16.4" cy="6.6" r="1.2" fill="#5e4b2c"/>
  </svg>`,

  'Дождевой червь': `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round">
    <path d="M4.5 16.5c2.2-3.5 4.8-3.8 6.8-1.5 2 2.2 4.6 2 6.8-2.2 1-1.9 1.6-3.8 1.2-5.5" stroke="#d98478" stroke-width="3.2"/>
    <path d="M9.6 14.3l1.4 1.3M14.8 14.6l1.3-1.4" stroke="#9e4e44" stroke-width="1.2"/>
  </svg>`,

  // === МЯСО И ЖИР ===
  'Сырое мясо': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M4.5 13.5c-.6-4 2.4-7.5 7.4-7.5 4.8 0 8.1 2.2 7.8 6.2-.3 3.7-3.6 6.3-8.4 6.1-4-.2-6.3-1.5-6.8-4.8z" fill="#b33430" stroke="#f0dfd0" stroke-width="1.5"/>
    <path d="M7.5 10.5c1.8 1.2 3.2 2.8 4.4 4.8M9.5 8.5c1.2.9 2.2 1.9 3 3.1" stroke="#f2d6cc" stroke-width="1.1" stroke-linecap="round" opacity="0.7"/>
    <ellipse cx="15.2" cy="11.6" rx="2.5" ry="1.9" fill="#f5efe2" stroke="#cbbba4" stroke-width="0.9"/>
    <ellipse cx="15.2" cy="11.6" rx="1" ry="0.7" fill="#9c3a34"/>
  </svg>`,

  'Жареное мясо': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M4.5 13.5c-.6-4 2.4-7.5 7.4-7.5 4.8 0 8.1 2.2 7.8 6.2-.3 3.7-3.6 6.3-8.4 6.1-4-.2-6.3-1.5-6.8-4.8z" fill="#8f4c24" stroke="#e0a96d" stroke-width="1.5"/>
    <path d="M7.5 9.2l4.2 6.2M11 8.4l4.2 6.2M14.5 8.8l2.8 4.2" stroke="#3d1e0d" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M9 4.5c0-1.1 1-1.6 1-2.5M14 4.5c0-1.1 1-1.6 1-2.5" stroke="#e8c79b" stroke-width="1.1" stroke-linecap="round" opacity="0.75"/>
  </svg>`,

  'Вяленое мясо': `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round">
    <path d="M7 5.5c-.8 4.5.4 8.5-.6 13M12 5c.8 4.8-.6 9 .4 13.5M17 5.8c-.7 4.2.5 8.2-.4 12.4" stroke="#7a3226" stroke-width="3.2"/>
    <path d="M5 5.5h14" stroke="#c9b484" stroke-width="1.4"/>
  </svg>`,

  'Копчёное мясо': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M6.5 15.5c0-4.8 2.4-8.5 5.8-8.5 3.4 0 5.5 3.2 5.2 7.8-.2 3.2-2.4 5.2-5.6 5.2-3.2 0-5.4-1.6-5.4-4.5z" fill="#632d1c" stroke="#c98552" stroke-width="1.5"/>
    <path d="M9.5 4.8c0-1.2 1.2-1.8 1.2-3M14 5c0-1.2 1.2-1.8 1.2-3" stroke="#b9c4be" stroke-width="1.2" stroke-linecap="round"/>
  </svg>`,

  'Змеиное мясо': `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round">
    <path d="M5.5 15.5c2.2-5 5.2-6 7.5-2.8 2.2 3.1 4.8 2 6-3.2" stroke="#cc6b66" stroke-width="4.2"/>
    <path d="M5.5 15.5c2.2-5 5.2-6 7.5-2.8 2.2 3.1 4.8 2 6-3.2" stroke="#f0d0c8" stroke-width="1.2" stroke-dasharray="2 3"/>
  </svg>`,

  'Медвежий жир': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M5.5 14c.4-3.8 3.2-6.8 6.8-6.8 3.8 0 6.5 2.7 6.2 6.6-.3 3.2-2.8 5-6.5 5-3.8 0-6.8-1.8-6.5-4.8z" fill="#ebd79e" stroke="#c49f52" stroke-width="1.5"/>
    <path d="M9 11c1.2-1.2 3-1.6 4.8-1.2" stroke="#fff8e0" stroke-width="1.6" stroke-linecap="round"/>
  </svg>`,

  // === РЫБА ===
  'Сырая рыба': `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <path d="M19.5 12c-2.6-3.8-6.8-5.2-11.2-3.5L4.5 6.8l1.4 5.2-1.4 5.2 3.8-1.7c4.4 1.7 8.6.3 11.2-3.5z" fill="#6f9fb8" stroke="#c5e3f2" stroke-width="1.4"/>
    <circle cx="15.6" cy="11.2" r="1.1" fill="#18262e"/>
    <path d="M12.2 9.4c-.7 1.6-.7 3.6 0 5.2" stroke="#3c677d" stroke-width="1.2" stroke-linecap="round"/>
  </svg>`,

  'Жареная рыба': `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <path d="M19.5 12c-2.6-3.8-6.8-5.2-11.2-3.5L4.5 6.8l1.4 5.2-1.4 5.2 3.8-1.7c4.4 1.7 8.6.3 11.2-3.5z" fill="#c27a34" stroke="#f0c37f" stroke-width="1.4"/>
    <path d="M10.5 9.6l1.5 4.8M13.5 9.4l1.4 5" stroke="#5c310e" stroke-width="1.3" stroke-linecap="round"/>
    <circle cx="16.2" cy="11.4" r="1" fill="#3a200b"/>
  </svg>`,

  'Вяленая рыба': `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <path d="M12 4.5c3.2 2.4 4.4 6.2 2.8 10.2l1.6 3.8-4.4-1.3-4.4 1.3 1.6-3.8C7.6 10.7 8.8 6.9 12 4.5z" fill="#ad7a3e" stroke="#e0bc80" stroke-width="1.3"/>
    <path d="M12 2.5v2" stroke="#d4c094" stroke-width="1.4" stroke-linecap="round"/>
    <circle cx="12" cy="8.2" r="0.9" fill="#38230c"/>
  </svg>`,

  'Копчёная рыба': `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <path d="M19.5 13c-2.6-3.6-6.8-4.8-11.2-3.2L4.5 8.2l1.4 4.8-1.4 4.8 3.8-1.6c4.4 1.6 8.6.4 11.2-3.2z" fill="#8c4e20" stroke="#e6a65c" stroke-width="1.4"/>
    <path d="M10 5.8c0-1.1 1-1.5 1-2.6M14 5.5c0-1.1 1-1.5 1-2.6" stroke="#c8d1cd" stroke-width="1.2" stroke-linecap="round"/>
    <circle cx="15.8" cy="12.2" r="1" fill="#2b1406"/>
  </svg>`,

  'Испорченная рыба': `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <path d="M19.5 13.5c-2.6-3.6-6.8-4.8-11.2-3.2L4.5 8.7l1.4 4.8-1.4 4.8 3.8-1.6c4.4 1.6 8.6.4 11.2-3.2z" fill="#687a42" stroke="#a6bf63" stroke-width="1.4"/>
    <path d="M15 12l2 2m0-2l-2 2" stroke="#242e12" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M9.5 6.8c.8-1-.8-2 0-3M14 6.5c.8-1-.8-2 0-3" stroke="#9ec454" stroke-width="1.2" stroke-linecap="round"/>
  </svg>`,

  // === ЯГОДЫ, ФРУКТЫ, ЯЙЦА, КОРНИ ===
  'Земляника': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M12 6.5c3.4 0 5.5 2.4 4.6 6.2-.8 3.3-2.9 6.3-4.6 6.8-1.7-.5-3.8-3.5-4.6-6.8-.9-3.8 1.2-6.2 4.6-6.2z" fill="#d93838" stroke="#ff9999" stroke-width="1.2"/>
    <path d="M9 6.5l3-2.2 3 2.2-1.8 1.4-1.2-1-1.2 1z" fill="#5da644"/>
    <circle cx="10.2" cy="10.5" r="0.7" fill="#ffe299"/><circle cx="13.8" cy="10.8" r="0.7" fill="#ffe299"/><circle cx="12" cy="14.2" r="0.7" fill="#ffe299"/>
  </svg>`,

  'Волчья ягода': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M12 4v4m0 0l-4 3m4-3l4 3" stroke="#5c7d48" stroke-width="1.5" stroke-linecap="round"/>
    <circle cx="8" cy="14" r="3.4" fill="#533278" stroke="#b388eb" stroke-width="1.2"/>
    <circle cx="16" cy="14" r="3.4" fill="#462869" stroke="#b388eb" stroke-width="1.2"/>
    <circle cx="12" cy="17.2" r="3.4" fill="#643b91" stroke="#cfa8ff" stroke-width="1.2"/>
  </svg>`,

  'Дикое яблоко': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M12 7.2c-3.8-1-7 1.6-6.8 5.8.2 3.8 2.8 7 5.5 7 .7 0 1.3-.3 1.3-.3s.6.3 1.3.3c2.7 0 5.3-3.2 5.5-7 .2-4.2-3-6.8-6.8-5.8z" fill="#c94336" stroke="#f09878" stroke-width="1.3"/>
    <path d="M12 7.2c0-2 .8-3.4 2.2-4" stroke="#7d5836" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M12.5 5.6c1.8-1.4 3.8-1.2 4.5.2-1.4 1.3-3.3 1.2-4.5-.2z" fill="#62a844"/>
  </svg>`,

  'Птичье яйцо': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M12 4.2c3.2 0 5.8 5 5.8 9.2 0 3.7-2.5 6.4-5.8 6.4s-5.8-2.7-5.8-6.4c0-4.2 2.6-9.2 5.8-9.2z" fill="#dce6dc" stroke="#a6baa8" stroke-width="1.4"/>
    <circle cx="10.2" cy="10.5" r="0.9" fill="#8ea391"/><circle cx="14" cy="13.5" r="1.1" fill="#8ea391"/><circle cx="11.2" cy="15.5" r="0.7" fill="#8ea391"/>
  </svg>`,

  'Жареное яйцо': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M6 12.8c-.8-3.2 1.8-6.4 5.4-6.6 3.2-.2 6.8 1.5 7.4 5.2.6 3.5-2 6.8-5.8 7-3.8.2-6.2-2.2-7-5.6z" fill="#f2efe6" stroke="#d1c8b4" stroke-width="1.3"/>
    <circle cx="12.2" cy="12.2" r="3.4" fill="#f2b233" stroke="#d98a16" stroke-width="1.1"/>
  </svg>`,

  'Съедобный корень': `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round">
    <path d="M12 6.5c-2.2 2.5-2.8 6.2-1.8 10.2M12 6.5c2 2.2 2.6 5.5 1.6 9.2" stroke="#b39268" stroke-width="3.2"/>
    <path d="M10.2 16.5l-2.6 3M13.6 15.8l2.5 3.2M12 16.5v3.5" stroke="#8c6e46" stroke-width="1.5"/>
    <path d="M12 6.5l-2-2.8M12 6.5l2.2-2.6" stroke="#6aa64c" stroke-width="1.6"/>
  </svg>`,

  'Жареный корень': `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round">
    <path d="M12 6.8c-2.2 2.5-2.8 6-1.8 9.8M12 6.8c2 2.2 2.6 5.3 1.6 8.8" stroke="#7d4a26" stroke-width="3.4"/>
    <path d="M10.2 16.5l-2.4 2.8M13.6 15.8l2.4 2.8" stroke="#522e14" stroke-width="1.5"/>
    <path d="M9.5 4.8c0-1 1-1.4 1-2.4M14 4.8c0-1 1-1.4 1-2.4" stroke="#e6b87d" stroke-width="1.2"/>
  </svg>`,

  // === ГРИБЫ ===
  'Белый гриб': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M4.8 12.2C5.2 7.4 8.2 4.8 12 4.8s6.8 2.6 7.2 7.4c0 .8-.8 1.2-2 1.2H6.8c-1.2 0-2-.4-2-1.2z" fill="#8c5830" stroke="#c9966b" stroke-width="1.3"/>
    <path d="M9.2 13.4c-.5 2.4-.7 4.4-.2 5.4.6 1 5.4 1 6 0 .5-1 .3-3-.2-5.4" fill="#ebe3d0" stroke="#bfb49b" stroke-width="1.3"/>
  </svg>`,

  'Сыроежка': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M4.5 11.2c.8-3.6 3.8-5.4 7.5-5.4s6.7 1.8 7.5 5.4c.2.9-.6 1.5-2 1.5h-11c-1.4 0-2.2-.6-2-1.5z" fill="#d4895e" stroke="#f2ba96" stroke-width="1.3"/>
    <path d="M10.2 12.7v6.3c0 .6 3.6.6 3.6 0v-6.3" fill="#ebe7dc" stroke="#bdb7a6" stroke-width="1.3"/>
  </svg>`,

  'Жареный гриб': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M5 12c.6-4 3.4-6.2 7-6.2s6.4 2.2 7 6.2c0 .8-.8 1.2-2 1.2H7c-1.2 0-2-.4-2-1.2z" fill="#70421c" stroke="#d99a4e" stroke-width="1.4"/>
    <path d="M9.8 13.2v5.4c0 .7 4.4.7 4.4 0v-5.4" fill="#b8844b" stroke="#7a5126" stroke-width="1.2"/>
    <path d="M9.5 4.2c0-1 .9-1.4.9-2.2M14 4.2c0-1 .9-1.4.9-2.2" stroke="#f0cca0" stroke-width="1.1" stroke-linecap="round"/>
  </svg>`,

  'Мухомор': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M4.5 12.2C5 7.4 8.2 4.8 12 4.8s7 2.6 7.5 7.4c0 .8-.8 1.2-2 1.2h-11c-1.2 0-2-.4-2-1.2z" fill="#d63029" stroke="#ff827a" stroke-width="1.2"/>
    <circle cx="9.2" cy="8.8" r="1.3" fill="#f7f4ec"/><circle cx="14.5" cy="8.2" r="1.1" fill="#f7f4ec"/><circle cx="12" cy="11" r="1.2" fill="#f7f4ec"/><circle cx="16.5" cy="11.2" r="0.9" fill="#f7f4ec"/>
    <path d="M10.2 13.4v5.8c0 .6 3.6.6 3.6 0v-5.8" fill="#f0ece2" stroke="#c2bbb0" stroke-width="1.3"/>
  </svg>`,

  // === ДЕРЕВО, КОРА, ЛИСТЬЯ, ШИШКИ ===
  'Ветка': `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round">
    <path d="M4.5 19.5L19 5" stroke="#8f633e" stroke-width="3.2"/>
    <path d="M11 13l-1.2-5.5M14.5 9.5l5 .8" stroke="#754f30" stroke-width="2.1"/>
  </svg>`,

  'Дрова': `<svg viewBox="0 0 24 24" fill="none">
    <rect x="4" y="12.5" width="13" height="5.5" rx="2.2" fill="#734f33" stroke="#b0845d" stroke-width="1.3"/>
    <circle cx="16.8" cy="15.2" r="2.6" fill="#dec496" stroke="#734f33" stroke-width="1.2"/>
    <rect x="6.5" y="6.8" width="12" height="5.2" rx="2.1" fill="#825a3a" stroke="#ba8d65" stroke-width="1.3"/>
    <circle cx="18.2" cy="9.4" r="2.4" fill="#e6cfa4" stroke="#734f33" stroke-width="1.2"/>
  </svg>`,

  'Кора': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M6.5 4.5l11 1.2-.8 13.6-10.8-1z" fill="#6b4930" stroke="#a67c5b" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M10 7.2l-.4 9.5M13.8 8l-.3 8.8" stroke="#452c1a" stroke-width="1.3" stroke-linecap="round"/>
  </svg>`,

  'Плохая кора': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M7 5.5l9.5 1-1.4 4.8 1.2 2.4-1.5 5-8.6-.8 1.1-4.5-1.3-2.5z" fill="#5e402a" stroke="#9e7458" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M9.5 8.5l4.2 3-3.4 4" stroke="#3b2515" stroke-width="1.2" stroke-linecap="round"/>
    <circle cx="18.2" cy="5.8" r="2.2" fill="#b87b4b"/>
  </svg>`,

  'Хорошая кора': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M6.5 4.5l11 1.2-.8 13.6-10.8-1z" fill="#754f34" stroke="#bd906c" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M10 7.2l-.4 9.5M13.8 8l-.3 8.8" stroke="#452c1a" stroke-width="1.3" stroke-linecap="round"/>
    <circle cx="18.2" cy="5.8" r="2.2" fill="#7bc96f"/>
  </svg>`,

  'Идеальная кора': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M6 4.2l12 1.1-.8 14.2-11.4-1z" fill="#875b39" stroke="#e8c37a" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M9.8 7l-.3 10M14 7.5l-.3 9.5" stroke="#4a2e19" stroke-width="1.3" stroke-linecap="round"/>
    <polygon points="18.2,3.4 19,5.2 21,5.4 19.5,6.7 20,8.6 18.2,7.6 16.4,8.6 16.9,6.7 15.4,5.4 17.4,5.2" fill="#f5d16c"/>
  </svg>`,

  'Береста': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M6.5 5.2c0-1 2.5-1.5 5.5-1.5s5.5.5 5.5 1.5v13.6c0 1-2.5 1.5-5.5 1.5s-5.5-.5-5.5-1.5V5.2z" fill="#f0ece1" stroke="#b8b09e" stroke-width="1.3"/>
    <path d="M8.5 8.5h3.5M13 11.2h2.8M8.8 14.5h4.2M12.2 17h3" stroke="#2c2a26" stroke-width="1.3" stroke-linecap="round"/>
  </svg>`,

  'Плохая береста': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M7 5.6l9.6-.4-.9 5.2 1 2.6-1.2 5.4-8.8.4.8-5-1.1-2.4z" fill="#dcd6c8" stroke="#a39a88" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M8.8 9.2h3.4M12 13.4h3.2M9.2 16.4h3.6" stroke="#36322d" stroke-width="1.2" stroke-linecap="round"/>
    <circle cx="18.2" cy="5.8" r="2.2" fill="#b87b4b"/>
  </svg>`,

  'Хорошая береста': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M6.5 5.2c0-1 2.5-1.5 5.5-1.5s5.5.5 5.5 1.5v13.6c0 1-2.5 1.5-5.5 1.5s-5.5-.5-5.5-1.5V5.2z" fill="#f2eee4" stroke="#bfb7a6" stroke-width="1.3"/>
    <path d="M8.5 8.5h3.5M13 11.2h2.8M8.8 14.5h4.2M12.2 17h3" stroke="#2c2a26" stroke-width="1.3" stroke-linecap="round"/>
    <circle cx="18.2" cy="5.8" r="2.2" fill="#7bc96f"/>
  </svg>`,

  'Идеальная береста': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M6.2 5c0-1 2.6-1.5 5.8-1.5s5.8.5 5.8 1.5v14c0 1-2.6 1.5-5.8 1.5S6.2 20 6.2 19V5z" fill="#faf7ef" stroke="#e8c37a" stroke-width="1.5"/>
    <path d="M8.5 8.5h3.8M13 11.2h2.8M8.8 14.5h4.2M12.2 17h3" stroke="#24221e" stroke-width="1.3" stroke-linecap="round"/>
    <polygon points="18.2,3.4 19,5.2 21,5.4 19.5,6.7 20,8.6 18.2,7.6 16.4,8.6 16.9,6.7 15.4,5.4 17.4,5.2" fill="#f5d16c"/>
  </svg>`,

  'Труха': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M4.5 17.5c1.8-4.2 4.4-6.5 7.5-6.5s5.8 2.3 7.5 6.5c-2.2 1.2-4.8 1.8-7.5 1.8s-5.3-.6-7.5-1.8z" fill="#85633f" stroke="#c49b6c" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M7.5 15l2-2.4M12 13.5l1.6 2.5M14.5 13l2.2 1.8M9.5 16.8h4" stroke="#4d341c" stroke-width="1.3" stroke-linecap="round"/>
    <circle cx="9.2" cy="9.2" r="1.2" fill="#b58d5e"/><circle cx="14.6" cy="8.6" r="1" fill="#c79e6d"/>
  </svg>`,

  'Трутовик': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M5 13.5c0-4.2 3.8-7 8.5-7 3.2 0 5.5 1.8 5.5 4.2 0 2.6-2.8 4.4-7 4.4H5z" fill="#a67442" stroke="#dfc090" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M7.5 10.5c2.2-1.2 5.4-1.4 8.2-.2M6.8 13h9.8" stroke="#633f1e" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M6.5 17.8c2-1.6 4.8-2 7.5-1.4 1.6.4 3 1.2 4 2.2-2.5.8-7.8 1-11.5-.8z" fill="#4f7836" stroke="#8ec468" stroke-width="1.1"/>
  </svg>`,

  'Испорченное мясо': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M4.8 13.5c0-4.2 3.5-7.4 8.2-7.2 3.8.2 6.4 2.6 6.4 6 0 3.4-2.8 6.2-7.2 6.4-4.2.2-7.4-1.8-7.4-5.2z" fill="#5e6b3d" stroke="#99ab68" stroke-width="1.4"/>
    <circle cx="14.2" cy="11.2" r="2.2" fill="#c4bfa8" stroke="#6d705c" stroke-width="1"/>
    <path d="M8.5 5.2c-.6-1 .4-1.6.2-2.5M12.5 4.6c-.6-1 .4-1.6.2-2.5M16.2 5.5c-.5-1 .4-1.5.2-2.3" stroke="#9ad45e" stroke-width="1.2" stroke-linecap="round"/>
  </svg>`,

  'Листья': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M5.5 18.5C5.5 11 10.5 5.5 18.5 5.5c0 8-5.5 13-13 13z" fill="#528f3d" stroke="#9ad47b" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M5.5 18.5L15 9M10 14l-.4-3.5M12.5 11.5l3.2.5" stroke="#d4f2be" stroke-width="1.1" stroke-linecap="round"/>
  </svg>`,

  'Сосновая шишка': `<svg viewBox="0 0 24 24" fill="none">
    <ellipse cx="12" cy="13" rx="5.4" ry="7.2" fill="#784d2c" stroke="#bf8a5a" stroke-width="1.3"/>
    <path d="M8 10.5l8 5M16 10.5l-8 5M8.8 7.8l6.4 4.2M15.2 7.8l-6.4 4.2" stroke="#4a2c15" stroke-width="1.2"/>
    <path d="M12 4.2v1.8" stroke="#8f633e" stroke-width="1.8" stroke-linecap="round"/>
  </svg>`,

  // === КАМНИ, УГОЛЬ, ГЛИНА, ПЕСОК ===
  'Древесный уголь': `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <polygon points="5,15 8,7.5 14.5,6.5 19,12 16.5,18.5 8.5,19" fill="#292d30" stroke="#768087" stroke-width="1.4"/>
    <path d="M9.5 11.5l3.5-2.2 2.2 3.2" stroke="#e87a35" stroke-width="1.1" stroke-linecap="round" opacity="0.8"/>
  </svg>`,

  'Гранит': `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <polygon points="4.5,15.5 7.5,7.5 14.5,6 19.5,11.5 17.5,18 7.5,18.5" fill="#7c8387" stroke="#c7d0d4" stroke-width="1.4"/>
    <path d="M7.5 7.5l4.2 5.2 5.8-1.2" stroke="#53595c" stroke-width="1.2"/>
  </svg>`,

  'Известняк': `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <polygon points="5,15.5 7.5,8 15.5,7 19,12.5 17,18 7,18" fill="#cfc7b2" stroke="#f0eadb" stroke-width="1.4"/>
    <path d="M7 12.2h10.5M8.2 15.2h8.2" stroke="#99917d" stroke-width="1.1" stroke-linecap="round"/>
  </svg>`,

  'Кремень': `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <polygon points="6,17.5 9,6 15.5,4.5 18.5,13 13,19.5" fill="#3a414a" stroke="#9fb0c4" stroke-width="1.4"/>
    <path d="M9 6l4 7.5 5.5-.5" stroke="#6c7a8c" stroke-width="1.2"/>
  </svg>`,

  'Острый скол камня': `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <polygon points="12,3.5 18,14.5 14.5,20 9.5,20 6,14.5" fill="#525b66" stroke="#c6d4e3" stroke-width="1.4"/>
    <path d="M12 3.5v16.5" stroke="#97a6b8" stroke-width="1.2"/>
  </svg>`,

  'Песок': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M3.5 18.5c2.5-6.2 5.4-9.5 8.5-9.5s6 3.3 8.5 9.5H3.5z" fill="#cfba82" stroke="#f0dfb0" stroke-width="1.3" stroke-linejoin="round"/>
    <circle cx="9.5" cy="15" r="0.8" fill="#8f7843"/><circle cx="13.5" cy="13.8" r="0.8" fill="#8f7843"/><circle cx="12" cy="16.5" r="0.8" fill="#8f7843"/>
  </svg>`,

  'Сырая глина': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M5.5 15c0-4.2 3-7.8 6.8-7.5 3.6.3 6.2 3.2 6.2 7 0 2.6-2.4 4.5-6.5 4.5s-6.5-1.5-6.5-4z" fill="#a86843" stroke="#db9b74" stroke-width="1.4"/>
    <path d="M9 11.5c1.5-.8 3.2-.8 4.8 0" stroke="#e8b899" stroke-width="1.2" stroke-linecap="round"/>
  </svg>`,

  // === ШКУРЫ, КОСТИ, ВЕРЁВКА, СТРЕЛЫ, ЯД, ШАЛАШ ===
  'Сырая шкура': `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <path d="M7.5 4.5L12 6l4.5-1.5 2 4-1.5 3.5 1.8 4-3 3.5L12 18l-3.8 1.5-3-3.5 1.8-4L5.5 8.5z" fill="#8a5f3d" stroke="#c99a71" stroke-width="1.4"/>
    <path d="M12 6v12" stroke="#614025" stroke-width="1.2" stroke-dasharray="2 2"/>
  </svg>`,

  'Выделанная шкура': `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <path d="M7.5 4.5L12 6l4.5-1.5 2 4-1.5 3.5 1.8 4-3 3.5L12 18l-3.8 1.5-3-3.5 1.8-4L5.5 8.5z" fill="#cfa06b" stroke="#f5d5a6" stroke-width="1.4"/>
    <path d="M9 10.5h6M9 14h6" stroke="#8f6335" stroke-width="1.1" stroke-linecap="round"/>
  </svg>`,

  'Кость': `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M7.5 16.5l9-9" stroke="#ebe4d1" stroke-width="3.6"/>
    <circle cx="6.5" cy="15.2" r="2.2" fill="#ebe4d1" stroke="#b5ab94" stroke-width="1"/>
    <circle cx="8.8" cy="17.5" r="2.2" fill="#ebe4d1" stroke="#b5ab94" stroke-width="1"/>
    <circle cx="15.2" cy="6.5" r="2.2" fill="#ebe4d1" stroke="#b5ab94" stroke-width="1"/>
    <circle cx="17.5" cy="8.8" r="2.2" fill="#ebe4d1" stroke="#b5ab94" stroke-width="1"/>
  </svg>`,

  'Верёвка': `<svg viewBox="0 0 24 24" fill="none">
    <ellipse cx="12" cy="12" rx="7" ry="5.5" stroke="#d4bd8c" stroke-width="3"/>
    <ellipse cx="12" cy="12" rx="7" ry="5.5" stroke="#8a7247" stroke-width="1" stroke-dasharray="3 2.5"/>
    <path d="M16.5 16.5l2.5 2.5" stroke="#d4bd8c" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`,

  'Стрела': `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M5 19L18.5 5.5" stroke="#b08456" stroke-width="2"/>
    <polygon points="19.5,4.5 14.5,6.2 17.8,9.5" fill="#9fb0c4" stroke="#dce6f2" stroke-width="1"/>
    <path d="M5.5 15.5l-.8 3.8 3.8-.8M8 13l-.6 2.8 2.8-.6" stroke="#ede7d8" stroke-width="1.4"/>
  </svg>`,

  'Отравленная стрела': `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M5 19L18.5 5.5" stroke="#b08456" stroke-width="2"/>
    <polygon points="19.5,4.5 14.5,6.2 17.8,9.5" fill="#4ad968" stroke="#b2ffc2" stroke-width="1"/>
    <circle cx="18.2" cy="11.2" r="1.2" fill="#4ad968"/>
    <path d="M5.5 15.5l-.8 3.8 3.8-.8" stroke="#ede7d8" stroke-width="1.4"/>
  </svg>`,

  'Змеиный яд': `<svg viewBox="0 0 24 24" fill="none">
    <path d="M12 4c3.6 4.8 6 7.8 6 11a6 6 0 1 1-12 0c0-3.2 2.4-6.2 6-11z" fill="#2aa84a" stroke="#98f5ae" stroke-width="1.4"/>
    <path d="M9.6 14.8c0 1.6 1 2.8 2.4 3" stroke="#d0ffdb" stroke-width="1.4" stroke-linecap="round"/>
  </svg>`,

  'Сложенный шалаш': `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <path d="M4.5 17.5L12 5.5l7.5 12H4.5z" fill="#6b5c42" stroke="#c9b48d" stroke-width="1.4"/>
    <path d="M12 5.5v12M9.5 17.5l2.5-5 2.5 5" stroke="#362c1e" stroke-width="1.3"/>
  </svg>`,

  // === МЕДИЦИНА И ТРАВЫ ===
  'Подорожник': `<svg viewBox="0 0 24 24" fill="none">
    <ellipse cx="12" cy="11" rx="5.5" ry="7.2" fill="#488f3a" stroke="#98db86" stroke-width="1.4"/>
    <path d="M12 4.5v15.5M9.5 7.5c-.5 2.5-.5 5 0 7.5M14.5 7.5c.5 2.5.5 5 0 7.5" stroke="#c8f2bc" stroke-width="1" stroke-linecap="round"/>
  </svg>`,

  'Тысячелистник': `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round">
    <path d="M12 20V9m0 6l-3.2-2.2M12 13l3.2-2.2" stroke="#5aa14a" stroke-width="1.8"/>
    <circle cx="9.2" cy="7.5" r="2.2" fill="#f5f2e4"/><circle cx="14.8" cy="7.5" r="2.2" fill="#f5f2e4"/><circle cx="12" cy="5.6" r="2.4" fill="#fffdf5"/>
  </svg>`,

  'Бинт из коры': `<svg viewBox="0 0 24 24" fill="none">
    <rect x="4.5" y="7" width="15" height="10" rx="3" fill="#e6dcc6" stroke="#b5a689" stroke-width="1.4"/>
    <path d="M12 9.2v5.6M9.2 12h5.6" stroke="#cf423c" stroke-width="2" stroke-linecap="round"/>
  </svg>`,

  'Травяная припарка': `<svg viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12.5" r="7" fill="#4f8240" stroke="#a6db93" stroke-width="1.4"/>
    <path d="M12 9v7M8.5 12.5h7" stroke="#f0ffe8" stroke-width="2" stroke-linecap="round"/>
  </svg>`,
};

const TOOL_ICONS = {
  axe: `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M5.5 19.5L15 10" stroke="#a8794c" stroke-width="2.6"/>
    <path d="M12.5 6.5l5-2.2 2.5 5.2-4.8 3.2-2.7-2.7z" fill="#7d8b96" stroke="#d4e0e8" stroke-width="1.3"/>
  </svg>`,

  knife: `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M5 19l4.2-4.2" stroke="#9e6d42" stroke-width="3"/>
    <path d="M9.5 14.5L19 5c.6 3.5-1.2 7.5-5.5 11.2l-4-1.7z" fill="#9fb0bd" stroke="#e2ecf5" stroke-width="1.3"/>
  </svg>`,

  bone_knife: `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M5 19l4.2-4.2" stroke="#6e4b30" stroke-width="3"/>
    <path d="M9.5 14.5L19 5c.6 3.5-1.2 7.5-5.5 11.2l-4-1.7z" fill="#ebe3cf" stroke="#fff9eb" stroke-width="1.3"/>
  </svg>`,

  spear: `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4.5 19.5L16.5 7.5" stroke="#a67749" stroke-width="2.3"/>
    <polygon points="20,4 13.8,6.5 17.5,10.2" fill="#92a2b0" stroke="#dce6f0" stroke-width="1.2"/>
  </svg>`,

  bone_spear: `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4.5 19.5L16.5 7.5" stroke="#a67749" stroke-width="2.3"/>
    <polygon points="20,4 13.8,6.5 17.5,10.2" fill="#ece4d0" stroke="#fff9eb" stroke-width="1.2"/>
  </svg>`,

  poison_spear: `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4.5 19.5L16.5 7.5" stroke="#a67749" stroke-width="2.3"/>
    <polygon points="20,4 13.8,6.5 17.5,10.2" fill="#ece4d0" stroke="#52e674" stroke-width="1.4"/>
    <circle cx="19" cy="9.5" r="1.3" fill="#4ad968"/>
  </svg>`,

  bow: `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M7.5 4.2c9 2.6 9 13 0 15.6" stroke="#b5804a" stroke-width="2.4"/>
    <line x1="7.5" y1="4.2" x2="7.5" y2="19.8" stroke="#dfd3b6" stroke-width="1.2"/>
    <path d="M5 12h13.5m-2.5-2l2.8 2-2.8 2" stroke="#dce6f0" stroke-width="1.3"/>
  </svg>`,

  rod: `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round">
    <path d="M4.5 19.5C8.5 14 12.5 8 17 5" stroke="#b0804f" stroke-width="2.2"/>
    <path d="M17 5c1.5 3.5 1.5 7 1.2 10.5" stroke="#d5e4eb" stroke-width="1.1"/>
    <circle cx="18.2" cy="16.8" r="2" fill="#db4035" stroke="#f5f2eb" stroke-width="1"/>
  </svg>`,

  torch: `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 3.2c2.5 2.4 3.8 4.4 3.8 6.4a3.8 3.8 0 1 1-7.6 0c0-2 1.3-4 3.8-6.4z" fill="#f27a24" stroke="#ffe180" stroke-width="1.3"/>
    <path d="M10.2 12.8h3.6l-.8 8h-2z" fill="#855a36" stroke="#c49568" stroke-width="1.2"/>
  </svg>`,

  vessel_bark: `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <path d="M8.5 5h7v2.8l1.8 2.7v8.2a2 2 0 0 1-2 2H8.7a2 2 0 0 1-2-2v-8.2l1.8-2.7z" fill="#e8e2d3" stroke="#9e9581" stroke-width="1.4"/>
    <path d="M7.5 13.5h9" stroke="#5eb8d4" stroke-width="2"/>
    <path d="M8 10h2.5M13.5 17h2.5" stroke="#36322c" stroke-width="1.2" stroke-linecap="round"/>
  </svg>`,

  vessel_clay: `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <path d="M8.5 5h7l-.8 3c2.5 1.4 3.8 3.8 3.8 6.5 0 3.2-2.6 5.5-6.5 5.5s-6.5-2.3-6.5-5.5c0-2.7 1.3-5.1 3.8-6.5L8.5 5z" fill="#b36842" stroke="#e6a683" stroke-width="1.4"/>
    <path d="M7.5 14.2h9" stroke="#5ec2e0" stroke-width="2" opacity="0.85"/>
  </svg>`,

  filter: `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <polygon points="4.5,5 19.5,5 14.2,13.2 14.2,19 9.8,17.2 9.8,13.2" fill="#6b5642" stroke="#c9b496" stroke-width="1.4"/>
    <line x1="7.2" y1="8.2" x2="16.8" y2="8.2" stroke="#d4bd8c" stroke-width="1.4"/>
    <line x1="9" y1="11" x2="15" y2="11" stroke="#32383d" stroke-width="1.6"/>
    <circle cx="12" cy="21" r="1.4" fill="#66c7e8"/>
  </svg>`,
};

export const GEAR_ICONS = {
  cloak: `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <path d="M8.5 5.2L12 6.8l3.5-1.6 4 4.2-1.8 10.2-5.7-1.4-5.7 1.4L4.5 9.4z" fill="#7d583a" stroke="#d9b189" stroke-width="1.4"/>
    <path d="M8.5 5.2c1.2 2 5.8 2 7 0" stroke="#f0dfc6" stroke-width="1.8" stroke-linecap="round"/>
  </svg>`,
  belt: `<svg viewBox="0 0 24 24" fill="none">
    <rect x="3.5" y="9" width="17" height="6" rx="2" fill="#6e4b30" stroke="#c4986c" stroke-width="1.4"/>
    <rect x="9.5" y="8.2" width="5" height="7.6" rx="1" fill="#3a3f45" stroke="#d9c698" stroke-width="1.4"/>
  </svg>`,
  sling: `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round">
    <path d="M5.5 18.5L18.5 5.5" stroke="#b58d5e" stroke-width="3.4"/>
    <circle cx="16.5" cy="7.5" r="2" fill="#3b4046" stroke="#e0cfad" stroke-width="1.2"/>
  </svg>`,
  pack: `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <path d="M8.5 7V5a3.5 3.5 0 0 1 7 0v2" stroke="#b59d76" stroke-width="1.6"/>
    <rect x="5.5" y="7" width="13" height="13" rx="2.2" fill="#52614a" stroke="#b0c2a5" stroke-width="1.4"/>
    <rect x="8" y="12" width="8" height="5" rx="1" fill="#3d4a37" stroke="#99ab8f" stroke-width="1.1"/>
  </svg>`,
  pockets: `<svg viewBox="0 0 24 24" fill="none" stroke-linejoin="round">
    <path d="M5.5 5.5h13v9.2a6.5 6.5 0 0 1-13 0V5.5z" fill="#465249" stroke="#a6b5aa" stroke-width="1.4"/>
    <path d="M5.5 9.2h13" stroke="#cfdcd2" stroke-width="1.3"/>
  </svg>`,
  backBow: TOOL_ICONS.bow,
};

const FALLBACK_RES_ICON = `<svg viewBox="0 0 24 24" fill="none">
  <polygon points="12,3.5 19.5,8 19.5,16 12,20.5 4.5,16 4.5,8" fill="#4d5c55" stroke="#b6c7bf" stroke-width="1.5"/>
</svg>`;

export function getToolIconSvg(tool) {
  if (!tool) return FALLBACK_RES_ICON;
  const tt = typeof tool === 'string' ? tool : tool.toolType;
  const name = typeof tool === 'object' ? (tool.name || '') : '';
  const isBone = typeof tool === 'object' && (tool.materialTag === 'bone' || name.includes('Кост'));

  if (tt === 'knife') return isBone ? TOOL_ICONS.bone_knife : TOOL_ICONS.knife;
  if (tt === 'spear') {
    if (typeof tool === 'object' && (tool.poisonCharges || 0) > 0) return TOOL_ICONS.poison_spear;
    return isBone ? TOOL_ICONS.bone_spear : TOOL_ICONS.spear;
  }
  if (tt === 'vessel') {
    return name.includes('Берест') ? TOOL_ICONS.vessel_bark : TOOL_ICONS.vessel_clay;
  }
  return TOOL_ICONS[tt] || FALLBACK_RES_ICON;
}

export function getResourceIconSvg(name) {
  if (!name) return FALLBACK_RES_ICON;
  if (RESOURCE_ICONS[name]) return RESOURCE_ICONS[name];
  const base = name.replace(/\s+\+\d+$/, '');
  if (RESOURCE_ICONS[base]) return RESOURCE_ICONS[base];
  return FALLBACK_RES_ICON;
}
