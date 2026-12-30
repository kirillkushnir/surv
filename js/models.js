import * as THREE from 'three';
import { getItemPbrMaps } from './textures.js';
import { createFlameEffect } from './fireEffect.js';
import { mergeGroupByMaterial } from './meshMerge.js';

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
  meatRaw: new THREE.MeshStandardMaterial({ color: 0x8f302c, roughness: 0.65 }),
  meatDried: new THREE.MeshStandardMaterial({ color: 0x6b2f21, roughness: 0.82 }),
  // Тёмно-изумрудный влажный яд для самого острия (без кислотной заливки всего наконечника)
  venom: new THREE.MeshStandardMaterial({
    color: 0x1a5e28,
    emissive: 0x0b2a12,
    emissiveIntensity: 0.65,
    roughness: 0.16,
    metalness: 0.08,
  }),
  leather: new THREE.MeshStandardMaterial({ color: 0x4b3523, roughness: 0.86 }),
  bobberRed: new THREE.MeshStandardMaterial({ color: 0xc2382b, roughness: 0.45 }),
  bobberWhite: new THREE.MeshStandardMaterial({ color: 0xebe8df, roughness: 0.5 }),
  line: new THREE.MeshBasicMaterial({ color: 0xd8dfd8, transparent: true, opacity: 0.65 }),
  // Новые материалы v1.5
  bone: new THREE.MeshStandardMaterial({ color: 0xe8e0cb, roughness: 0.62 }),
  hideRaw: new THREE.MeshStandardMaterial({ color: 0x8c6240, map: PBR.wood.map, roughness: 0.92 }),
  hideTanned: new THREE.MeshStandardMaterial({ color: 0xc29563, map: PBR.wood.map, roughness: 0.82 }),
  herbGreen: new THREE.MeshStandardMaterial({ color: 0x4b8a3b, roughness: 0.76 }),
  yarrowBloom: new THREE.MeshStandardMaterial({ color: 0xf0eed8, roughness: 0.7 }),
  bandage: new THREE.MeshStandardMaterial({ color: 0xdccfb4, roughness: 0.9 }),
  poultice: new THREE.MeshStandardMaterial({ color: 0x5f8545, roughness: 0.85 }),
};

let cachedOrganicMeatMat = null;
let cachedSteakGeo = null;

/**
 * Узнаваемый приплюснутый асимметричный кусок мяса на кости (стейк/окорок) с плоской UV-развёрткой
 * (никаких спиральных колец и сферического «закручивания» на полюсе).
 */
export function createOrganicSteakGeometry() {
  if (cachedSteakGeo) return cachedSteakGeo;
  const shape = new THREE.Shape();
  shape.moveTo(-0.115, -0.025);
  shape.bezierCurveTo(-0.132, 0.042, -0.072, 0.088, 0.005, 0.078);
  shape.bezierCurveTo(0.068, 0.070, 0.128, 0.052, 0.132, 0.004);
  shape.bezierCurveTo(0.136, -0.044, 0.085, -0.084, 0.012, -0.076);
  shape.bezierCurveTo(-0.045, -0.070, -0.098, -0.080, -0.115, -0.025);

  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.028,
    bevelEnabled: true,
    bevelThickness: 0.011,
    bevelSize: 0.011,
    bevelSegments: 2,
    curveSegments: 10,
  });
  // Укладываем стейк плашмя по горизонтали (верхняя грань смотрит в +Y)
  g.rotateX(-Math.PI / 2);
  g.computeBoundingBox();
  const bb = g.boundingBox;
  const minX = bb.min.x;
  const spanX = Math.max(0.001, bb.max.x - bb.min.x);
  const minZ = bb.min.z;
  const spanZ = Math.max(0.001, bb.max.z - bb.min.z);
  const midY = (bb.min.y + bb.max.y) * 0.5;
  g.translate(0, -midY, 0);

  // Ровные плоские UV сверху-вниз [0..1] под текстуру стейка (красная мякоть + жировая кайма + белая косточка)
  const pos = g.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uvs[i * 2] = (pos.getX(i) - minX) / spanX;
    uvs[i * 2 + 1] = (pos.getZ(i) - minZ) / spanZ;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  cachedSteakGeo = g;
  return cachedSteakGeo;
}

export function getOrganicMeatMaterial() {
  if (cachedOrganicMeatMat) return cachedOrganicMeatMat;
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const s = 256;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d');
    if (ctx) {
      // Светлая тонкая кайма жира по самому внешнему краю стейка
      ctx.fillStyle = '#efe5d4';
      ctx.fillRect(0, 0, s, s);

      // Насыщенно-красная свежая мякоть внутри жировой каймы
      const drawSteakSilhouette = (inset) => {
        const w = s - inset * 2;
        const h = s - inset * 2;
        ctx.beginPath();
        ctx.moveTo(inset + w * 0.07, inset + h * 0.55);
        ctx.bezierCurveTo(inset + w * 0.02, inset + h * 0.18, inset + w * 0.30, inset + h * 0.04, inset + w * 0.54, inset + h * 0.08);
        ctx.bezierCurveTo(inset + w * 0.80, inset + h * 0.12, inset + w * 0.97, inset + h * 0.25, inset + w * 0.96, inset + h * 0.52);
        ctx.bezierCurveTo(inset + w * 0.95, inset + h * 0.78, inset + w * 0.76, inset + h * 0.95, inset + w * 0.50, inset + h * 0.92);
        ctx.bezierCurveTo(inset + w * 0.26, inset + h * 0.89, inset + w * 0.11, inset + h * 0.88, inset + w * 0.07, inset + h * 0.55);
        ctx.closePath();
      };

      const fleshGrad = ctx.createLinearGradient(0, 0, s, s);
      fleshGrad.addColorStop(0.0, '#a82924');
      fleshGrad.addColorStop(0.5, '#8f1e1b');
      fleshGrad.addColorStop(1.0, '#741715');
      drawSteakSilhouette(16);
      ctx.fillStyle = fleshGrad;
      ctx.fill();

      // Обрезаем мраморные прожилки строго по границе мякоти
      ctx.save();
      drawSteakSilhouette(18);
      ctx.clip();

      // Тонкая диагональная мышечная текстура
      ctx.strokeStyle = 'rgba(110, 18, 16, 0.34)';
      ctx.lineWidth = 2.6;
      for (let i = -4; i < 16; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 22, 0);
        ctx.quadraticCurveTo(i * 22 + 30, s * 0.5, i * 22 + 12, s);
        ctx.stroke();
      }

      // Нежные мраморные прожилки жира (асимметричные, естественные)
      ctx.strokeStyle = 'rgba(244, 232, 214, 0.62)';
      ctx.lineWidth = 2.4;
      const veins = [
        [[26, 98], [92, 76], [156, 114], [228, 92]],
        [[42, 162], [108, 146], [162, 178], [218, 152]],
        [[78, 36], [118, 86], [132, 140], [116, 212]],
        [[148, 42], [170, 96], [198, 134], [224, 188]],
        [[46, 62], [86, 118], [62, 182], [88, 218]],
      ];
      for (const v of veins) {
        ctx.beginPath();
        ctx.moveTo(v[0][0], v[0][1]);
        ctx.bezierCurveTo(v[1][0], v[1][1], v[2][0], v[2][1], v[3][0], v[3][1]);
        ctx.stroke();
      }

      // Небольшой светлый прослой жира вокруг косточки
      ctx.fillStyle = 'rgba(242, 230, 212, 0.72)';
      ctx.beginPath();
      ctx.ellipse(s * 0.68, s * 0.46, 28, 22, -0.25, 0, Math.PI * 2);
      ctx.fill();

      // Чёткая белая круглая косточка в разрезе с костным мозгом
      ctx.fillStyle = '#f4efe2';
      ctx.beginPath();
      ctx.ellipse(s * 0.68, s * 0.46, 21, 16, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#d4c9b2';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#99473e';
      ctx.beginPath();
      ctx.ellipse(s * 0.68, s * 0.46, 9.5, 7, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      cachedOrganicMeatMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.55,
        metalness: 0.02,
      });
      return cachedOrganicMeatMat;
    }
  }
  cachedOrganicMeatMat = MATS.meatRaw;
  return cachedOrganicMeatMat;
}

export function createToolMesh(toolOrType) {
  const tool = typeof toolOrType === 'string' ? { toolType: toolOrType } : toolOrType;
  const toolType = tool.toolType;
  const isBone = tool.materialTag === 'bone' || (tool.name && tool.name.includes('Кост'));
  const g = new THREE.Group();

  if (toolType === 'axe') {
    // Аккуратное изогнутое топорище из 3 сегментов
    const lowerHaft = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.022, 0.30, 6), MATS.wood);
    lowerHaft.position.set(0.008, 0.04, 0);
    lowerHaft.rotation.z = -0.08;
    g.add(lowerHaft);
    const midHaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.017, 0.24, 6), MATS.wood);
    midHaft.position.set(0.0, 0.28, 0);
    midHaft.rotation.z = 0.05;
    g.add(midHaft);
    const topHaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.019, 0.16, 6), MATS.wood);
    topHaft.position.set(-0.005, 0.46, 0);
    g.add(topHaft);
    // Кожаная обмотка рукояти
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.022, 0.14, 6), MATS.leather);
    grip.position.set(0.009, -0.02, 0);
    grip.rotation.z = -0.08;
    g.add(grip);
    // Каменный/кремнёвый клин с обухом и заострённым лезвием
    const poll = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.072, 0.044), MATS.stone);
    poll.position.set(-0.02, 0.47, 0);
    g.add(poll);
    const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.056, 0.13, 4), MATS.flint);
    blade.rotation.z = -Math.PI / 2;
    blade.rotation.x = Math.PI / 4;
    blade.scale.set(0.95, 1.0, 0.46);
    blade.position.set(0.075, 0.47, 0);
    g.add(blade);
    // Перекрёстная обмотка верёвкой/кожей
    const lashA = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.078, 0.052), MATS.rope);
    lashA.position.set(-0.002, 0.47, 0);
    lashA.rotation.z = 0.22;
    g.add(lashA);
    const lashB = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.076, 0.054), MATS.leather);
    lashB.position.set(-0.002, 0.47, 0);
    lashB.rotation.z = -0.22;
    g.add(lashB);
  } else if (toolType === 'rod') {
    // Тонкий конусный гибкий прут удочки (без вида толстой дубины)
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.26, 6), MATS.leather);
    handle.position.y = 0.05;
    g.add(handle);
    const blank = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.016, 1.38, 6), MATS.wood);
    blank.position.y = 0.84;
    g.add(blank);
    // Катушка + пропускные кольца
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.036, 8), MATS.leather);
    reel.rotation.z = Math.PI / 2;
    reel.position.set(0, 0.16, 0.034);
    g.add(reel);
    for (const gy of [0.58, 0.96, 1.32, 1.52]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0025, 4, 8), MATS.stone);
      ring.position.set(0, gy, 0.014);
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
    }
    // Тонкая леска и маленький красно-белый поплавок на конце
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.34, 4), MATS.line);
    line.position.set(0, 1.35, 0.028);
    g.add(line);
    const bobTop = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), MATS.bobberRed);
    bobTop.scale.set(0.85, 1.25, 0.85);
    bobTop.position.set(0, 1.19, 0.028);
    g.add(bobTop);
    const bobBot = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), MATS.bobberWhite);
    bobBot.scale.set(0.85, 1.1, 0.85);
    bobBot.position.set(0, 1.168, 0.028);
    g.add(bobBot);
  } else if (toolType === 'bow') {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.34, 6), MATS.leather);
    grip.position.set(0, 0, 0.08);
    g.add(grip);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.019, 0.46, 6), MATS.wood);
    upper.position.set(0, 0.35, -0.02);
    upper.rotation.x = -0.5;
    g.add(upper);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.012, 0.46, 6), MATS.wood);
    lower.position.set(0, -0.35, -0.02);
    lower.rotation.x = 0.5;
    g.add(lower);
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 1.08, 4), MATS.rope);
    str.position.set(0, 0, -0.13);
    g.add(str);
  } else if (toolType === 'spear') {
    // Более тонкое натуральное древко
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.021, 1.40, 6), MATS.wood);
    shaft.position.y = 0.46;
    g.add(shaft);
    // Обмотка верёвкой и кожей у основания наконечника
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.09, 7), MATS.leather);
    collar.position.y = 1.13;
    g.add(collar);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.0255, 0.0255, 0.04, 7), MATS.rope);
    cord.position.y = 1.15;
    g.add(cord);
    // Плоский вытянутый костяной/кремнёвый наконечник реалистичного размера (в 2 раза аккуратнее)
    const baseTipMat = isBone ? MATS.bone : MATS.flint;
    const tipBase = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.19, 4), baseTipMat);
    tipBase.scale.set(1.0, 1.0, 0.36);
    tipBase.position.y = 1.265;
    g.add(tipBase);
    // Яд — только тёмно-изумрудный влажный налёт на самом острие + мелкие капельки
    if ((tool.poisonCharges || 0) > 0) {
      const venomEdge = new THREE.Mesh(new THREE.ConeGeometry(0.021, 0.095, 4), MATS.venom);
      venomEdge.scale.set(1.04, 1.0, 0.42);
      venomEdge.position.y = 1.32;
      g.add(venomEdge);
      const dropGeo = new THREE.SphereGeometry(0.0085, 5, 4);
      const d1 = new THREE.Mesh(dropGeo, MATS.venom);
      d1.scale.set(0.8, 1.35, 0.8);
      d1.position.set(0.012, 1.29, 0.006);
      g.add(d1);
      const d2 = new THREE.Mesh(dropGeo, MATS.venom);
      d2.scale.set(0.7, 1.2, 0.7);
      d2.position.set(-0.01, 1.325, -0.005);
      g.add(d2);
    }
  } else if (toolType === 'knife') {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.18, 6), isBone ? MATS.leather : MATS.wood);
    g.add(handle);
    const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.024, 0.028, 6), MATS.rope);
    guard.position.y = 0.095;
    g.add(guard);
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.21, 4), isBone ? MATS.bone : MATS.flint);
    blade.scale.set(1.0, 1.0, 0.34);
    blade.position.y = 0.205;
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
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.72, 6), MATS.wood);
    shaft.position.y = 0.24;
    g.add(shaft);
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.03, 0.05, 6), MATS.rope);
    wrap.position.y = 0.54;
    g.add(wrap);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.04, 0.16, 7), MATS.coal);
    head.position.y = 0.63;
    g.add(head);

    let torchFlameGroup = null;
    if (tool.lit) {
      const flameFx = createFlameEffect({
        scale: 0.30,
        intensity: 3.4,
        withSmoke: false,
        withEmbers: false,
        withSparks: true,
        withLight: true,
        lightDistance: 14,
        lightDecay: 1.5,
        lightY: 0.6,
      });
      flameFx.group.position.y = 0.70;
      flameFx.group.userData.torchFlameFx = flameFx;
      torchFlameGroup = flameFx.group;
      g.add(flameFx.group);
    }
    mergeGroupByMaterial(g, { skipSet: torchFlameGroup ? new Set([torchFlameGroup]) : null });
    return g;
  } else {
    // Фильтр для воды
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 6), MATS.bark);
    cone.rotation.x = Math.PI;
    g.add(cone);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.05, 6), MATS.rope);
    band.position.y = 0.09;
    g.add(band);
  }
  mergeGroupByMaterial(g);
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
  } else if (
    name === 'Береста' ||
    name === 'Плохая береста' ||
    name === 'Хорошая береста' ||
    name === 'Идеальная береста'
  ) {
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.28, 7), MATS.birch);
    g.add(roll);
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.035, 0.04), MATS.coal);
    mark.position.y = 0.04;
    g.add(mark);
  } else if (
    name === 'Кора' ||
    name === 'Плохая кора' ||
    name === 'Хорошая кора' ||
    name === 'Идеальная кора'
  ) {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 0.055), MATS.bark);
    g.add(piece);
  } else if (name === 'Труха' || name === 'Трутовик') {
    const pile = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12, 0), name === 'Трутовик' ? MATS.woodLight : MATS.bark);
    pile.scale.set(1.25, 0.65, 1.15);
    g.add(pile);
  } else if (name === 'Испорченное мясо') {
    const steak = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13, 0), MATS.fishSpoiled);
    steak.scale.set(1.3, 0.45, 0.95);
    g.add(steak);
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
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.62, 5), MATS.wood);
    g.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.095, 4), MATS.flint);
    tip.scale.set(1, 1, 0.4);
    tip.position.y = 0.34;
    g.add(tip);
    if (name === 'Отравленная стрела') {
      const vTip = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.05, 4), MATS.venom);
      vTip.scale.set(1.05, 1, 0.45);
      vTip.position.y = 0.368;
      g.add(vTip);
    }
    const fletch = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.095, 0.01), MATS.birch);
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
          : getOrganicMeatMaterial();
    const chunk = new THREE.Mesh(createOrganicSteakGeometry(), mat);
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
  'Плохая береста',
  'Хорошая береста',
  'Идеальная береста',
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

  mergeGroupByMaterial(g, { forceCastShadow: false, forceReceiveShadow: true });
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

  mergeGroupByMaterial(g, { forceCastShadow: false });
  return g;
}