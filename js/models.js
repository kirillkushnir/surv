import * as THREE from 'three';
import { getItemPbrMaps } from './textures.js';

const PBR = getItemPbrMaps();

const MATS = {
  wood: new THREE.MeshStandardMaterial({ color: 0x755338, map: PBR.wood.map, normalMap: PBR.wood.normalMap, roughness: 0.85 }),
  woodLight: new THREE.MeshStandardMaterial({ color: 0xdcc294, map: PBR.wood.map, roughness: 0.8 }),
  stone: new THREE.MeshStandardMaterial({ color: 0x858a8c, map: PBR.rock.map, normalMap: PBR.rock.normalMap, roughness: 0.82 }),
  flint: new THREE.MeshStandardMaterial({ color: 0x3a3f45, map: PBR.rock.map, normalMap: PBR.rock.normalMap, roughness: 0.52, metalness: 0.12 }),
  limestone: new THREE.MeshStandardMaterial({ color: 0xc2bba8, map: PBR.rock.map, normalMap: PBR.rock.normalMap, roughness: 0.88 }),
  rope: new THREE.MeshStandardMaterial({ color: 0xcfb98f, map: PBR.wood.map, roughness: 0.92 }),
  birch: new THREE.MeshStandardMaterial({ color: 0xf0ede3, map: PBR.birch.map, normalMap: PBR.birch.normalMap, roughness: 0.82 }),
  bark: new THREE.MeshStandardMaterial({ color: 0x6e4e36, map: PBR.bark.map, normalMap: PBR.bark.normalMap, roughness: 0.92 }),
  clay: new THREE.MeshStandardMaterial({ color: 0xa36945, map: PBR.rock.map, roughness: 0.78 }),
  sand: new THREE.MeshStandardMaterial({ color: 0xc9b380, map: PBR.rock.map, roughness: 0.92 }),
  coal: new THREE.MeshStandardMaterial({ color: 0x26292c, map: PBR.rock.map, roughness: 0.95 }),
  apple: new THREE.MeshStandardMaterial({ color: 0xc24336, roughness: 0.38 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x52823c, map: PBR.foliage.map, roughness: 0.8 }),
  fishRaw: new THREE.MeshStandardMaterial({ color: 0x82a9bd, roughness: 0.32, metalness: 0.15 }),
  fishCooked: new THREE.MeshStandardMaterial({ color: 0xbd7a3d, roughness: 0.65 }),
  fishDried: new THREE.MeshStandardMaterial({ color: 0xa6733c, roughness: 0.75 }),
  fishSpoiled: new THREE.MeshStandardMaterial({ color: 0x6d7d55, roughness: 0.72 }),
  worm: new THREE.MeshStandardMaterial({ color: 0xcf7e76, roughness: 0.45 }),
  grub: new THREE.MeshStandardMaterial({ color: 0xe3dcbe, roughness: 0.5 }),
  root: new THREE.MeshStandardMaterial({ color: 0xa38865, map: PBR.wood.map, roughness: 0.86 }),
  rootCooked: new THREE.MeshStandardMaterial({ color: 0x734d30, map: PBR.wood.map, roughness: 0.78 }),
  waterClean: new THREE.MeshBasicMaterial({ color: 0x52a8bd }),
  waterRaw: new THREE.MeshBasicMaterial({ color: 0x4b786c }),
  flameOuter: new THREE.MeshBasicMaterial({ color: 0xf26d21 }),
  flameInner: new THREE.MeshBasicMaterial({ color: 0xffdc6b }),
  rag: new THREE.MeshStandardMaterial({ color: 0x94785b, map: PBR.wood.map, roughness: 0.95 }),
  berryRed: new THREE.MeshStandardMaterial({ color: 0xcf3838, roughness: 0.38 }),
  berryDark: new THREE.MeshStandardMaterial({ color: 0x3e2a5c, roughness: 0.34 }),
  mushBrown: new THREE.MeshStandardMaterial({ color: 0x82522f, roughness: 0.6 }),
  mushPink: new THREE.MeshStandardMaterial({ color: 0xcf8e5d, roughness: 0.56 }),
  egg: new THREE.MeshStandardMaterial({ color: 0xdce6d8, roughness: 0.4 }),
  eggCooked: new THREE.MeshStandardMaterial({ color: 0xf2b949, roughness: 0.55 }),
  meatRaw: new THREE.MeshStandardMaterial({ color: 0xb04848, roughness: 0.48 }),
  meatDried: new THREE.MeshStandardMaterial({ color: 0x6b2f21, roughness: 0.82 }),
  venom: new THREE.MeshStandardMaterial({ color: 0x56a832, roughness: 0.22, metalness: 0.1 }),
  // Новые материалы v1.5
  bone: new THREE.MeshStandardMaterial({ color: 0xe6dfc8, roughness: 0.62 }),
  hideRaw: new THREE.MeshStandardMaterial({ color: 0x8c6240, map: PBR.wood.map, roughness: 0.92 }),
  hideTanned: new THREE.MeshStandardMaterial({ color: 0xc29563, map: PBR.wood.map, roughness: 0.82 }),
  herbGreen: new THREE.MeshStandardMaterial({ color: 0x4b8a3b, roughness: 0.76 }),
  yarrowBloom: new THREE.MeshStandardMaterial({ color: 0xf0eed8, roughness: 0.7 }),
  bandage: new THREE.MeshStandardMaterial({ color: 0xdccfb4, roughness: 0.9 }),
  poultice: new THREE.MeshStandardMaterial({ color: 0x5f8545, roughness: 0.85 }),
};

export function createToolMesh(toolOrType) {
  const tool = typeof toolOrType === 'string' ? { toolType: toolOrType } : toolOrType;
  const toolType = tool.toolType;
  const isBone = tool.materialTag === 'bone' || (tool.name && tool.name.includes('Кост'));
  const g = new THREE.Group();

  if (toolType === 'axe') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.85, 5), MATS.wood);
    shaft.position.y = 0.25;
    g.add(shaft);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.1), MATS.stone);
    head.position.set(0.08, 0.56, 0);
    g.add(head);
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.12), MATS.rope);
    tie.position.set(0.01, 0.54, 0);
    g.add(tie);
  } else if (toolType === 'rod') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.035, 1.65, 5), MATS.wood);
    pole.position.y = 0.75;
    g.add(pole);
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 6), MATS.rope);
    reel.rotation.z = Math.PI / 2;
    reel.position.set(0, 0.2, 0.05);
    g.add(reel);
  } else if (toolType === 'bow') {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.42, 5), MATS.wood);
    grip.position.set(0, 0, 0.09);
    g.add(grip);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.48, 5), MATS.wood);
    upper.position.set(0, 0.37, -0.02);
    upper.rotation.x = -0.52;
    g.add(upper);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.018, 0.48, 5), MATS.wood);
    lower.position.set(0, -0.37, -0.02);
    lower.rotation.x = 0.52;
    g.add(lower);
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.14, 4), MATS.rope);
    str.position.set(0, 0, -0.14);
    g.add(str);
  } else if (toolType === 'spear') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.5, 5), MATS.wood);
    shaft.position.y = 0.5;
    g.add(shaft);
    const tipMat = (tool.poisonCharges || 0) > 0 ? MATS.venom : isBone ? MATS.bone : MATS.flint;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.3, 4), tipMat);
    tip.position.y = 1.33;
    g.add(tip);
    if (isBone) {
      const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.08, 6), MATS.rope);
      tie.position.y = 1.18;
      g.add(tie);
    }
  } else if (toolType === 'knife') {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 5), isBone ? MATS.rope : MATS.wood);
    g.add(handle);
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.28, 4), isBone ? MATS.bone : MATS.flint);
    blade.position.y = 0.23;
    g.add(blade);
  } else if (toolType === 'vessel') {
    const isBark = tool.name && tool.name.includes('Берест');
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.115, 0.09, 0.22, 7),
      isBark ? MATS.birch : MATS.clay
    );
    g.add(pot);
    if (isBark) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.04, 7), MATS.rope);
      g.add(band);
    }
    if (tool.waterAmount > 0) {
      const top = new THREE.Mesh(
        new THREE.CircleGeometry(0.095, 7),
        tool.waterType === 'clean' ? MATS.waterClean : MATS.waterRaw
      );
      top.rotation.x = -Math.PI / 2;
      top.position.y = 0.112;
      g.add(top);
    }
  } else if (toolType === 'torch') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.72, 5), MATS.wood);
    shaft.position.y = 0.24;
    g.add(shaft);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.052, 0.18, 6), MATS.rag);
    head.position.y = 0.62;
    g.add(head);

    if (tool.lit) {
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.28, 5), MATS.flameOuter);
      outer.position.y = 0.82;
      outer.userData.torchPart = 'outer';
      g.add(outer);

      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.17, 5), MATS.flameInner);
      inner.position.y = 0.78;
      inner.userData.torchPart = 'inner';
      g.add(inner);

      const light = new THREE.PointLight(0xff9238, 3.4, 14, 1.5);
      light.position.y = 0.9;
      light.userData.torchPart = 'light';
      g.add(light);
    }
  } else {
    // Фильтр для воды
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 6), MATS.bark);
    cone.rotation.x = Math.PI;
    g.add(cone);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.05, 6), MATS.rope);
    band.position.y = 0.09;
    g.add(band);
  }
  return g;
}

export function createResourceMesh(name) {
  const g = new THREE.Group();

  if (name === 'Ветка') {
    const main = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.034, 0.56, 5), MATS.wood);
    g.add(main);
    const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.22, 4), MATS.wood);
    twig.position.set(0.07, 0.1, 0);
    twig.rotation.z = -0.7;
    g.add(twig);
  } else if (name === 'Дрова') {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.105, 0.54, 6), MATS.bark);
    g.add(log);
    const endA = new THREE.Mesh(new THREE.CircleGeometry(0.09, 6), MATS.woodLight);
    endA.rotation.x = -Math.PI / 2;
    endA.position.y = 0.272;
    g.add(endA);
  } else if (name === 'Береста') {
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.28, 7), MATS.birch);
    g.add(roll);
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.035, 0.04), MATS.coal);
    mark.position.y = 0.04;
    g.add(mark);
  } else if (name === 'Кора') {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 0.055), MATS.bark);
    g.add(piece);
  } else if (name === 'Верёвка') {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.032, 5, 10), MATS.rope);
    g.add(coil);
  } else if (name === 'Кремень') {
    const rock = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), MATS.flint);
    rock.scale.set(1.2, 0.78, 0.9);
    g.add(rock);
  } else if (name === 'Гранит') {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.15, 0), MATS.stone);
    rock.scale.set(1.15, 0.8, 1.0);
    g.add(rock);
  } else if (name === 'Известняк') {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), MATS.limestone);
    rock.scale.set(1.25, 0.65, 1.0);
    g.add(rock);
  } else if (name === 'Острый скол камня') {
    const shard = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 3), MATS.flint);
    g.add(shard);
  } else if (name === 'Песок') {
    const pile = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.14, 7), MATS.sand);
    g.add(pile);
  } else if (name === 'Сырая глина') {
    const lump = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13, 0), MATS.clay);
    lump.scale.set(1.2, 0.72, 1.0);
    g.add(lump);
  } else if (name === 'Древесный уголь') {
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Mesh(new THREE.DodecahedronGeometry(0.075, 0), MATS.coal);
      c.position.set((i - 1) * 0.07, (i % 2) * 0.04, (i % 2 ? 0.04 : -0.03));
      g.add(c);
    }
  } else if (name === 'Дикое яблоко') {
    const apple = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), MATS.apple);
    g.add(apple);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.04), MATS.leaf);
    leaf.position.set(0.03, 0.11, 0);
    leaf.rotation.z = 0.4;
    g.add(leaf);
  } else if (name === 'Сосновая шишка') {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.2, 6), MATS.bark);
    g.add(cone);
  } else if (
    name === 'Сырая рыба' ||
    name === 'Жареная рыба' ||
    name === 'Испорченная рыба' ||
    name === 'Вяленая рыба' ||
    name === 'Копчёная рыба'
  ) {
    const mat =
      name === 'Жареная рыба'
        ? MATS.fishCooked
        : name === 'Испорченная рыба'
          ? MATS.fishSpoiled
          : name === 'Вяленая рыба' || name === 'Копчёная рыба'
            ? MATS.fishDried
            : MATS.fishRaw;
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), mat);
    body.scale.set(0.55, 1.7, 0.75);
    g.add(body);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.14, 3), mat);
    tail.position.y = -0.22;
    g.add(tail);
  } else if (name === 'Дождевой червь') {
    const worm = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.022, 5, 8, Math.PI * 1.4), MATS.worm);
    g.add(worm);
  } else if (name === 'Личинка') {
    const grub = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.16, 6), MATS.grub);
    g.add(grub);
  } else if (name === 'Съедобный корень' || name === 'Жареный корень') {
    const mat = name === 'Жареный корень' ? MATS.rootCooked : MATS.root;
    const r = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.26, 5), mat);
    r.rotation.x = Math.PI;
    g.add(r);
  } else if (name === 'Стрела' || name === 'Отравленная стрела') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.62, 4), MATS.wood);
    g.add(shaft);
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.036, 0.12, 4),
      name === 'Отравленная стрела' ? MATS.venom : MATS.flint
    );
    tip.position.y = 0.34;
    g.add(tip);
    const fletch = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.015), MATS.birch);
    fletch.position.y = -0.25;
    g.add(fletch);
  } else if (name === 'Земляника' || name === 'Волчья ягода') {
    const mat = name === 'Земляника' ? MATS.berryRed : MATS.berryDark;
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.055, 0), mat);
      b.position.set((i - 1) * 0.06, (i % 2) * 0.04, (i === 1 ? 0.04 : -0.02));
      g.add(b);
    }
    const lf = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.07), MATS.leaf);
    lf.position.y = -0.05;
    g.add(lf);
  } else if (name === 'Белый гриб' || name === 'Сыроежка' || name === 'Мухомор' || name === 'Жареный гриб') {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.14, 5), MATS.woodLight);
    stem.position.y = -0.03;
    g.add(stem);
    const capMat =
      name === 'Мухомор'
        ? MATS.berryRed
        : name === 'Сыроежка'
          ? MATS.mushPink
          : name === 'Жареный гриб'
            ? MATS.rootCooked
            : MATS.mushBrown;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.09, 6), capMat);
    cap.position.y = 0.06;
    g.add(cap);
  } else if (name === 'Птичье яйцо' || name === 'Жареное яйцо') {
    const egg = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 7, 6),
      name === 'Жареное яйцо' ? MATS.eggCooked : MATS.egg
    );
    egg.scale.set(0.85, 1.2, 0.85);
    g.add(egg);
  } else if (
    name === 'Змеиное мясо' ||
    name === 'Сырое мясо' ||
    name === 'Жареное мясо' ||
    name === 'Вяленое мясо' ||
    name === 'Копчёное мясо'
  ) {
    const mat =
      name === 'Жареное мясо'
        ? MATS.fishCooked
        : name === 'Вяленое мясо' || name === 'Копчёное мясо'
          ? MATS.meatDried
          : MATS.meatRaw;
    const chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), mat);
    chunk.scale.set(1.25, 0.72, 0.85);
    g.add(chunk);
  } else if (name === 'Змеиный яд') {
    const sac = new THREE.Mesh(new THREE.SphereGeometry(0.085, 7, 6), MATS.venom);
    sac.scale.set(0.85, 1.15, 0.85);
    g.add(sac);
  } else if (name === 'Сырая шкура' || name === 'Выделанная шкура') {
    const mat = name === 'Выделанная шкура' ? MATS.hideTanned : MATS.hideRaw;
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.34, 7), mat);
    g.add(roll);
    const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.102, 0.102, 0.045, 7), MATS.rope);
    g.add(tie);
  } else if (name === 'Кость') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.36, 5), MATS.bone);
    g.add(shaft);
    for (const sy of [-0.18, 0.18]) {
      for (const sx of [-0.028, 0.028]) {
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 5, 4), MATS.bone);
        knob.position.set(sx, sy, 0);
        g.add(knob);
      }
    }
  } else if (name === 'Подорожник') {
    for (let i = 0; i < 3; i++) {
      const lf = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.018, 0.19), MATS.herbGreen);
      const a = (i / 3) * Math.PI * 2;
      lf.position.set(Math.cos(a) * 0.05, 0.02, Math.sin(a) * 0.05);
      lf.rotation.set(0.28, a, 0.12);
      g.add(lf);
    }
  } else if (name === 'Тысячелистник') {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.28, 4), MATS.herbGreen);
    g.add(stem);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.036, 5, 4), MATS.yarrowBloom);
      fl.position.set(Math.cos(a) * 0.04, 0.14 + (i % 2) * 0.02, Math.sin(a) * 0.04);
      g.add(fl);
    }
  } else if (name === 'Бинт из коры') {
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 8), MATS.bandage);
    g.add(roll);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.018), MATS.bandage);
    tail.position.set(0.08, 0, 0.04);
    tail.rotation.y = 0.5;
    g.add(tail);
  } else if (name === 'Травяная припарка') {
    const pad = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), MATS.poultice);
    pad.scale.set(1.2, 0.6, 1.0);
    g.add(pad);
    const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.018, 5, 8), MATS.bandage);
    wrap.rotation.x = Math.PI / 2;
    g.add(wrap);
  } else if (name === 'Листья') {
    for (let i = 0; i < 4; i++) {
      const lf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.09), MATS.leaf);
      const a = (i / 4) * Math.PI * 2;
      lf.position.set(Math.cos(a) * 0.05, i * 0.015, Math.sin(a) * 0.05);
      lf.rotation.set(0.15, a, 0.1);
      g.add(lf);
    }
  } else if (name === 'Сложенный шалаш') {
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.62, 7), MATS.leaf);
    g.add(roll);
    for (const off of [-0.07, 0.07]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.78, 5), MATS.wood);
      pole.position.set(off, 0, 0.06);
      g.add(pole);
    }
    for (const yOff of [-0.18, 0.18]) {
      const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.04, 7), MATS.rope);
      strap.position.y = yOff;
      g.add(strap);
    }
  } else {
    const pouch = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12, 0), MATS.rope);
    g.add(pouch);
  }

  return g;
}

const LAY_FLAT_TOOLS = new Set(['axe', 'rod', 'bow', 'spear', 'knife', 'torch']);
const LAY_FLAT_RESOURCES = new Set([
  'Ветка',
  'Дрова',
  'Береста',
  'Кость',
  'Стрела',
  'Отравленная стрела',
  'Сырая рыба',
  'Жареная рыба',
  'Вяленая рыба',
  'Копчёная рыба',
  'Испорченная рыба',
  'Съедобный корень',
  'Жареный корень',
]);

export function createPickupVisual(payload) {
  let mesh;
  if (payload.itemType === 'tool') {
    mesh = createToolMesh({ ...payload.tool, lit: false });
    if (LAY_FLAT_TOOLS.has(payload.tool.toolType)) {
      mesh.rotation.z = Math.PI / 2;
      mesh.position.x = 0.25;
    }
    mesh.scale.setScalar(0.95);
  } else {
    mesh = createResourceMesh(payload.itemName);
    if (LAY_FLAT_RESOURCES.has(payload.itemName)) {
      mesh.rotation.z = Math.PI / 2;
    }
    mesh.scale.setScalar(1.35);
  }
  mesh.traverse((child) => {
    if (child.isMesh) child.castShadow = true;
  });
  return mesh;
}

function makeRoundedRectShape(w, h, r) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rad = Math.min(r, hw, hh);
  const s = new THREE.Shape();
  s.moveTo(-hw + rad, -hh);
  s.lineTo(hw - rad, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + rad);
  s.lineTo(hw, hh - rad);
  s.quadraticCurveTo(hw, hh, hw - rad, hh);
  s.lineTo(-hw + rad, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - rad);
  s.lineTo(-hw, -hh + rad);
  s.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
  return s;
}

// Компактная нагрудная сумка-подсумок в стиле рюкзака survivor.glb (без «картонной коробки»)
export function createFrontPackMesh() {
  const g = new THREE.Group();
  g.name = 'FrontChestPack';

  const canvasMat = new THREE.MeshStandardMaterial({
    color: 0x5c5d46,
    roughness: 0.9,
    metalness: 0.02,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x4b3828,
    roughness: 0.84,
    metalness: 0.04,
  });
  const pocketMat = new THREE.MeshStandardMaterial({
    color: 0x69674e,
    roughness: 0.92,
    metalness: 0.02,
  });
  const buckleMat = new THREE.MeshStandardMaterial({
    color: 0x9b8458,
    roughness: 0.48,
    metalness: 0.55,
  });

  // 1. Основной сглаженный корпус (глубина ~0.115 м вместо 0.20 м, скруглённые грани)
  const bodyGeo = new THREE.ExtrudeGeometry(makeRoundedRectShape(0.24, 0.19, 0.04), {
    depth: 0.072,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.018,
    bevelSegments: 3,
    curveSegments: 6,
  });
  bodyGeo.center();
  const body = new THREE.Mesh(bodyGeo, canvasMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // 2. Закруглённый верхний клапан, нависающий на переднюю часть
  const flapGeo = new THREE.ExtrudeGeometry(makeRoundedRectShape(0.245, 0.088, 0.026), {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 5,
  });
  flapGeo.center();
  const flap = new THREE.Mesh(flapGeo, trimMat);
  flap.position.set(0, 0.068, 0.048);
  flap.rotation.x = 0.16;
  flap.castShadow = true;
  g.add(flap);

  // 3. Два компактных передних накладных кармана-подсумка
  const pocketGeo = new THREE.ExtrudeGeometry(makeRoundedRectShape(0.088, 0.086, 0.02), {
    depth: 0.02,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.007,
    bevelSegments: 2,
    curveSegments: 4,
  });
  pocketGeo.center();
  for (const sx of [-0.064, 0.064]) {
    const pocket = new THREE.Mesh(pocketGeo, pocketMat);
    pocket.position.set(sx, -0.028, 0.056);
    pocket.castShadow = true;
    g.add(pocket);
  }

  // 4. Два вертикальных кожаных ремешка с матовыми латунными пряжками
  const strapGeo = new THREE.BoxGeometry(0.022, 0.17, 0.012);
  const buckleGeo = new THREE.BoxGeometry(0.03, 0.022, 0.016);
  for (const sx of [-0.064, 0.064]) {
    const strap = new THREE.Mesh(strapGeo, trimMat);
    strap.position.set(sx, 0.012, 0.064);
    g.add(strap);

    const buckle = new THREE.Mesh(buckleGeo, buckleMat);
    buckle.position.set(sx, 0.022, 0.07);
    g.add(buckle);
  }

  // 5. Плечевые лямки и боковые ремешки-крепления, уходящие назад на торс
  const shoulderGeo = new THREE.BoxGeometry(0.032, 0.21, 0.014);
  for (const sx of [-0.095, 0.095]) {
    const sh = new THREE.Mesh(shoulderGeo, trimMat);
    sh.position.set(sx, 0.145, -0.045);
    sh.rotation.x = 0.62;
    sh.rotation.z = sx > 0 ? -0.14 : 0.14;
    g.add(sh);
  }
  const sideStrapGeo = new THREE.BoxGeometry(0.016, 0.026, 0.12);
  for (const sx of [-0.138, 0.138]) {
    const side = new THREE.Mesh(sideStrapGeo, trimMat);
    side.position.set(sx, -0.02, -0.065);
    side.rotation.y = sx > 0 ? -0.22 : 0.22;
    g.add(side);
  }

  return g;
}

// Активное деревянное весло для анимации гребли в руках персонажа
export function createRaftPaddleMesh() {
  const g = new THREE.Group();
  g.name = 'ActiveRaftPaddle';
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x856040,
    roughness: 0.86,
    flatShading: true,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x5c4128,
    roughness: 0.9,
  });

  // Древко вдоль локальной оси +Y (совпадает с Weapon_Socket)
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 1.68, 6), woodMat);
  shaft.position.y = 0.28;
  shaft.castShadow = true;
  g.add(shaft);

  // Поперечная рукоять-упор сверху
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 6), gripMat);
  handle.rotation.z = Math.PI / 2;
  handle.position.y = -0.56;
  g.add(handle);

  // Лопасть весла внизу (+Y, уходящая в воду)
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.52, 0.028), woodMat);
  blade.position.y = 1.12;
  blade.castShadow = true;
  g.add(blade);

  return g;
}