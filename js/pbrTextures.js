import * as THREE from 'three';

const loader = new THREE.TextureLoader();

function configureTex(tex, isColor, repeatX = 1, repeatY = 1) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function tryLoad(url, isColor, onOk, rx = 1, ry = 1) {
  loader.load(
    url,
    (tex) => {
      configureTex(tex, isColor, rx, ry);
      onOk(tex);
    },
    undefined,
    () => {
      // Файл ещё не добавлен — тихо оставляем фоллбэк
    }
  );
}

export function loadRealPbrTextures(worldMaterials, onLayerLoaded = () => {}) {
  const base = './assets/textures/';

  const maps = {
    forest: worldMaterials.ground.map,
    sand: worldMaterials.ground.map,
    rock: worldMaterials.rocks.granite.map,
    clay: worldMaterials.ground.map,
    flags: {
      forest: 0,
      sand: 0,
      rock: 0,
      clay: 0,
    },
  };

  // 1. Лесной грунт / мох / хвоя
  tryLoad(base + 'forest_color.jpg', true, (tex) => {
    maps.forest = tex;
    maps.flags.forest = 1;
    onLayerLoaded('forest', tex);
  });
  tryLoad(base + 'forest_normal.jpg', false, (tex) => {
    worldMaterials.ground.normalMap = tex;
    worldMaterials.ground.normalScale.set(1.25, 1.25);
    worldMaterials.ground.needsUpdate = true;
  }, 48, 48);

  // 2. Песок и галька у воды
  tryLoad(base + 'sand_color.jpg', true, (tex) => {
    maps.sand = tex;
    maps.flags.sand = 1;
    onLayerLoaded('sand', tex);
  });

  // 3. Камень / скала (для склонов, скальников и всех валунов)
  tryLoad(base + 'rock_color.jpg', true, (tex) => {
    maps.rock = tex;
    maps.flags.rock = 1;
    for (const key of ['flint', 'granite', 'limestone']) {
      if (worldMaterials.rocks[key]) {
        worldMaterials.rocks[key].map = tex;
        worldMaterials.rocks[key].needsUpdate = true;
      }
    }
    onLayerLoaded('rock', tex);
  });
  tryLoad(base + 'rock_normal.jpg', false, (tex) => {
    for (const key of ['flint', 'granite', 'limestone']) {
      if (worldMaterials.rocks[key]) {
        worldMaterials.rocks[key].normalMap = tex;
        worldMaterials.rocks[key].normalScale.set(1.35, 1.35);
        worldMaterials.rocks[key].needsUpdate = true;
      }
    }
  }, 2, 2);

  // 4. Глина / влажная земля
  tryLoad(base + 'clay_color.jpg', true, (tex) => {
    maps.clay = tex;
    maps.flags.clay = 1;
    onLayerLoaded('clay', tex);
  });

  // 5. Настоящая кора деревьев
  tryLoad(base + 'bark_color.jpg', true, (tex) => {
    if (worldMaterials.bark.pine) {
      worldMaterials.bark.pine.map = tex;
      worldMaterials.bark.pine.color.setHex(0xd8c8b8);
      worldMaterials.bark.pine.needsUpdate = true;
    }
    if (worldMaterials.bark.apple) {
      worldMaterials.bark.apple.map = tex;
      worldMaterials.bark.apple.color.setHex(0xd0beab);
      worldMaterials.bark.apple.needsUpdate = true;
    }
    if (worldMaterials.campfireLog) {
      worldMaterials.campfireLog.map = tex;
      worldMaterials.campfireLog.needsUpdate = true;
    }
  }, 2, 3);
  tryLoad(base + 'bark_normal.jpg', false, (tex) => {
    for (const k of ['pine', 'apple']) {
      if (worldMaterials.bark[k]) {
        worldMaterials.bark[k].normalMap = tex;
        worldMaterials.bark[k].normalScale.set(1.4, 1.4);
        worldMaterials.bark[k].needsUpdate = true;
      }
    }
  }, 2, 3);

  return maps;
}