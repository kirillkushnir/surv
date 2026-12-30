import * as THREE from 'three';

/**
 * Генерирует набор плавных скелетных AnimationClip для Mixamo-рига (mixamorig:*),
 * когда в загруженном .glb нет встроенных клипов (например, tressa-pin-small.glb).
 *
 * Все углы задаются в мировых осях персонажа (+X влево/вправо, +Y вверх, +Z вперёд)
 * и автоматически проецируются в локальное пространство каждой кости относительно её
 * фактической позы покоя — поэтому кости никогда не выворачиваются и не перекручиваются.
 */

const _qWorld = new THREE.Quaternion();
const _qParentWorld = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qDeltaWorld = new THREE.Quaternion();
const _qRest = new THREE.Quaternion();
const _qLocal = new THREE.Quaternion();
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);
const _eul = new THREE.Euler(0, 0, 0, 'XYZ');

function findMixamoBone(root, shortName) {
  return (
    root.getObjectByName(`mixamorig:${shortName}`) ||
    root.getObjectByName(`mixamorig${shortName}`) ||
    root.getObjectByName(shortName) ||
    null
  );
}

/**
 * Вычисляет локальный кватернион кости для желаемого мирового дельта-поворота (rx, ry, rz)
 * поверх её исходного rest-поворота.
 */
function makeWorldDeltaQuat(bone, restData, rx = 0, ry = 0, rz = 0) {
  _eul.set(rx, ry, rz, 'YXZ');
  _qDeltaWorld.setFromEuler(_eul);

  // qWorldTarget = qDeltaWorld * qRestWorld
  // qLocalTarget = inv(qParentRestWorld) * qWorldTarget
  _qWorld.copy(_qDeltaWorld).multiply(restData.worldQuat);
  _qLocal.copy(restData.parentWorldQuatInv).multiply(_qWorld);
  _qLocal.normalize();
  return _qLocal.clone();
}

function buildRestMap(root, boneList) {
  root.updateMatrixWorld(true);
  const map = new Map();
  for (const bone of boneList) {
    if (!bone) continue;
    const worldQuat = new THREE.Quaternion();
    bone.getWorldQuaternion(worldQuat);
    const parentWorldQuatInv = new THREE.Quaternion();
    if (bone.parent) {
      bone.parent.getWorldQuaternion(_qParentWorld);
      parentWorldQuatInv.copy(_qParentWorld).invert();
    } else {
      parentWorldQuatInv.identity();
    }
    map.set(bone.name, {
      bone,
      restPos: bone.position.clone(),
      restQuat: bone.quaternion.clone(),
      worldQuat,
      parentWorldQuatInv,
    });
  }
  return map;
}

/**
 * Создаёт AnimationClip из таблицы ключевых кадров:
 * poses: Array<{ t: number, bones: { [shortName]: [rx, ry, rz] }, hipsDy?: number }>
 */
function buildClipFromPoses(clipName, root, bonesByShort, restMap, poses) {
  const boneTracks = new Map();
  const times = poses.map((p) => p.t);

  // Собираем все кости, участвующие хотя бы в одном ключевом кадре
  const touched = new Set();
  for (const pose of poses) {
    for (const key of Object.keys(pose.bones || {})) {
      if (bonesByShort[key]) touched.add(key);
    }
  }

  const tracks = [];
  for (const key of touched) {
    const bone = bonesByShort[key];
    const rd = restMap.get(bone.name);
    if (!rd) continue;
    const values = [];
    for (const pose of poses) {
      const rot = (pose.bones && pose.bones[key]) || [0, 0, 0];
      const q = makeWorldDeltaQuat(bone, rd, rot[0], rot[1], rot[2]);
      values.push(q.x, q.y, q.z, q.w);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, values));
  }

  // Опциональное вертикальное смещение таза (дыхание, шаг, присед)
  const hips = bonesByShort.Hips;
  if (hips && poses.some((p) => typeof p.hipsDy === 'number' && p.hipsDy !== 0)) {
    const rd = restMap.get(hips.name);
    if (rd) {
      // Переводим мировое смещение по Y в локальное пространство родителя Hips
      const posValues = [];
      const parentWorldMatInv = new THREE.Matrix4();
      if (hips.parent) {
        hips.parent.updateMatrixWorld(true);
        parentWorldMatInv.copy(hips.parent.matrixWorld).invert();
      }
      const worldOffset = new THREE.Vector3();
      const localDelta = new THREE.Vector3();
      const origin = new THREE.Vector3(0, 0, 0).applyMatrix4(parentWorldMatInv);
      for (const pose of poses) {
        const dy = pose.hipsDy || 0;
        worldOffset.set(0, dy, 0).applyMatrix4(parentWorldMatInv).sub(origin);
        localDelta.copy(rd.restPos).add(worldOffset);
        posValues.push(localDelta.x, localDelta.y, localDelta.z);
      }
      tracks.push(new THREE.VectorKeyframeTrack(`${hips.name}.position`, times, posValues));
    }
  }

  return new THREE.AnimationClip(clipName, times[times.length - 1], tracks);
}

/**
 * Базовое опускание рук из T-pose в естественную расслабленную стойку без зажима у бёдер и клиппинга с обвесом.
 * В Mixamo T-pose левая рука смотрит по +X, правая по -X:
 * поворот вокруг мировой оси Z на -1.10 / +1.10 опускает плечи с естественным зазором от корпуса и разгрузки,
 * а мягкий сгиб в локтях держит кисти слегка вперёд и готовыми к хвату оружия.
 */
function relaxedArms(overrides = {}) {
  return {
    LeftShoulder: [0, 0, -0.05],
    RightShoulder: [0, 0, 0.05],
    LeftArm: [0.12, 0.08, -1.10],
    RightArm: [0.12, -0.08, 1.10],
    LeftForeArm: [-0.36, 0.14, 0.05],
    RightForeArm: [-0.36, -0.14, -0.05],
    LeftHand: [0, 0, -0.04],
    RightHand: [0, 0, 0.04],
    ...overrides,
  };
}

export function isMixamoRig(root) {
  return !!(findMixamoBone(root, 'Hips') && findMixamoBone(root, 'RightArm') && findMixamoBone(root, 'LeftUpLeg'));
}

/**
 * Строит полный набор клипов выжившего для Mixamo-скелета:
 * Idle, Walk, Run, Crouch, Attack, BowAim, Gather, Raft.
 */
export function buildMixamoProceduralClips(root) {
  const shortNames = [
    'Hips',
    'Spine',
    'Spine1',
    'Spine2',
    'Neck',
    'Head',
    'LeftShoulder',
    'LeftArm',
    'LeftForeArm',
    'LeftHand',
    'RightShoulder',
    'RightArm',
    'RightForeArm',
    'RightHand',
    'LeftUpLeg',
    'LeftLeg',
    'LeftFoot',
    'RightUpLeg',
    'RightLeg',
    'RightFoot',
  ];

  const bonesByShort = {};
  const foundList = [];
  for (const s of shortNames) {
    const b = findMixamoBone(root, s);
    if (b) {
      bonesByShort[s] = b;
      foundList.push(b);
    }
  }
  if (!bonesByShort.Hips || !bonesByShort.RightArm || !bonesByShort.LeftArm) {
    return [];
  }

  const restMap = buildRestMap(root, foundList);

  // 1. IDLE (живая расслабленная стойка с дыханием, мягким переносом веса и свободными руками)
  const idle = buildClipFromPoses('Idle', root, bonesByShort, restMap, [
    {
      t: 0.0,
      hipsDy: 0.0,
      bones: {
        ...relaxedArms(),
        Hips: [0, 0.04, 0.01],
        Spine: [0.02, -0.02, 0],
        Spine2: [0.02, -0.01, 0],
        Head: [0.01, 0.03, 0],
        LeftUpLeg: [-0.03, 0.04, 0.03],
        LeftLeg: [0.06, 0, 0],
        RightUpLeg: [0.02, -0.04, -0.03],
        RightLeg: [0.04, 0, 0],
      },
    },
    {
      t: 1.5,
      hipsDy: -0.012,
      bones: {
        ...relaxedArms({
          LeftShoulder: [0, 0, -0.03],
          RightShoulder: [0, 0, 0.03],
          LeftArm: [0.16, 0.09, -1.07],
          RightArm: [0.15, -0.09, 1.07],
          LeftForeArm: [-0.42, 0.15, 0.05],
          RightForeArm: [-0.40, -0.15, -0.05],
        }),
        Hips: [0, -0.02, -0.01],
        Spine: [0.04, 0.02, 0],
        Spine2: [0.05, 0.02, 0],
        Head: [-0.01, -0.04, 0.01],
        LeftUpLeg: [-0.05, 0.04, 0.03],
        LeftLeg: [0.09, 0, 0],
        RightUpLeg: [0.0, -0.04, -0.03],
        RightLeg: [0.07, 0, 0],
      },
    },
    {
      t: 3.0,
      hipsDy: 0.0,
      bones: {
        ...relaxedArms(),
        Hips: [0, 0.04, 0.01],
        Spine: [0.02, -0.02, 0],
        Spine2: [0.02, -0.01, 0],
        Head: [0.01, 0.03, 0],
        LeftUpLeg: [-0.03, 0.04, 0.03],
        LeftLeg: [0.06, 0, 0],
        RightUpLeg: [0.02, -0.04, -0.03],
        RightLeg: [0.04, 0, 0],
      },
    },
  ]);

  // 2. WALK (мягкий естественный шаг без клиппинга рук о бедра и подсумки)
  const walk = buildClipFromPoses('Walk', root, bonesByShort, restMap, [
    {
      t: 0.0,
      hipsDy: -0.018,
      bones: {
        ...relaxedArms({
          LeftArm: [0.32, 0.08, -1.07],
          LeftForeArm: [-0.48, 0.14, 0.05],
          RightArm: [-0.22, -0.07, 1.07],
          RightForeArm: [-0.24, -0.10, -0.05],
        }),
        Hips: [0.02, 0.07, 0.02],
        Spine: [0.05, -0.05, -0.01],
        Spine2: [0.04, -0.05, 0],
        Head: [-0.03, 0.02, 0],
        LeftUpLeg: [-0.40, 0, 0.02],
        LeftLeg: [0.18, 0, 0],
        LeftFoot: [-0.12, 0, 0],
        RightUpLeg: [0.34, 0, -0.02],
        RightLeg: [0.32, 0, 0],
        RightFoot: [0.14, 0, 0],
      },
    },
    {
      t: 0.25,
      hipsDy: 0.014,
      bones: {
        ...relaxedArms({
          LeftArm: [0.10, 0.08, -1.08],
          LeftForeArm: [-0.36, 0.13, 0.05],
          RightArm: [0.10, -0.08, 1.08],
          RightForeArm: [-0.36, -0.13, -0.05],
        }),
        Hips: [0.01, 0, -0.02],
        Spine: [0.05, 0, 0],
        Spine2: [0.03, 0, 0],
        Head: [-0.02, 0, 0],
        LeftUpLeg: [-0.06, 0, 0.02],
        LeftLeg: [0.12, 0, 0],
        LeftFoot: [0.0, 0, 0],
        RightUpLeg: [-0.18, 0, -0.02],
        RightLeg: [0.60, 0, 0],
        RightFoot: [0.08, 0, 0],
      },
    },
    {
      t: 0.5,
      hipsDy: -0.018,
      bones: {
        ...relaxedArms({
          LeftArm: [-0.22, 0.07, -1.07],
          LeftForeArm: [-0.24, 0.10, 0.05],
          RightArm: [0.32, -0.08, 1.07],
          RightForeArm: [-0.48, -0.14, -0.05],
        }),
        Hips: [0.02, -0.07, -0.02],
        Spine: [0.05, 0.05, 0.01],
        Spine2: [0.04, 0.05, 0],
        Head: [-0.03, -0.02, 0],
        LeftUpLeg: [0.34, 0, 0.02],
        LeftLeg: [0.32, 0, 0],
        LeftFoot: [0.14, 0, 0],
        RightUpLeg: [-0.40, 0, -0.02],
        RightLeg: [0.18, 0, 0],
        RightFoot: [-0.12, 0, 0],
      },
    },
    {
      t: 0.75,
      hipsDy: 0.014,
      bones: {
        ...relaxedArms({
          LeftArm: [0.10, 0.08, -1.08],
          LeftForeArm: [-0.36, 0.13, 0.05],
          RightArm: [0.10, -0.08, 1.08],
          RightForeArm: [-0.36, -0.13, -0.05],
        }),
        Hips: [0.01, 0, 0.02],
        Spine: [0.05, 0, 0],
        Spine2: [0.03, 0, 0],
        Head: [-0.02, 0, 0],
        LeftUpLeg: [-0.18, 0, 0.02],
        LeftLeg: [0.60, 0, 0],
        LeftFoot: [0.08, 0, 0],
        RightUpLeg: [-0.06, 0, -0.02],
        RightLeg: [0.12, 0, 0],
        RightFoot: [0.0, 0, 0],
      },
    },
    {
      t: 1.0,
      hipsDy: -0.018,
      bones: {
        ...relaxedArms({
          LeftArm: [0.32, 0.08, -1.07],
          LeftForeArm: [-0.48, 0.14, 0.05],
          RightArm: [-0.22, -0.07, 1.07],
          RightForeArm: [-0.24, -0.10, -0.05],
        }),
        Hips: [0.02, 0.07, 0.02],
        Spine: [0.05, -0.05, -0.01],
        Spine2: [0.04, -0.05, 0],
        Head: [-0.03, 0.02, 0],
        LeftUpLeg: [-0.40, 0, 0.02],
        LeftLeg: [0.18, 0, 0],
        LeftFoot: [-0.12, 0, 0],
        RightUpLeg: [0.34, 0, -0.02],
        RightLeg: [0.32, 0, 0],
        RightFoot: [0.14, 0, 0],
      },
    },
  ]);

  // 3. RUN (энергичный бег с наклоном корпуса и согнутыми локтями)
  const run = buildClipFromPoses('Run', root, bonesByShort, restMap, [
    {
      t: 0.0,
      hipsDy: -0.04,
      bones: {
        ...relaxedArms({
          LeftArm: [0.68, 0.12, -1.12],
          LeftForeArm: [-0.95, 0.12, -0.06],
          RightArm: [-0.56, -0.1, 1.12],
          RightForeArm: [-0.82, -0.1, 0.06],
        }),
        Hips: [0.08, 0.14, 0.03],
        Spine: [0.14, -0.09, -0.02],
        Spine2: [0.12, -0.1, 0],
        Head: [-0.14, 0.04, 0],
        LeftUpLeg: [-0.74, 0, 0.02],
        LeftLeg: [0.34, 0, 0],
        LeftFoot: [-0.15, 0, 0],
        RightUpLeg: [0.58, 0, -0.02],
        RightLeg: [0.78, 0, 0],
        RightFoot: [0.22, 0, 0],
      },
    },
    {
      t: 0.16,
      hipsDy: 0.035,
      bones: {
        ...relaxedArms({
          LeftArm: [0.14, 0.08, -1.14],
          LeftForeArm: [-0.9, 0.1, -0.06],
          RightArm: [0.14, -0.08, 1.14],
          RightForeArm: [-0.9, -0.1, 0.06],
        }),
        Hips: [0.06, 0, -0.02],
        Spine: [0.12, 0, 0],
        Spine2: [0.1, 0, 0],
        Head: [-0.12, 0, 0],
        LeftUpLeg: [-0.15, 0, 0.02],
        LeftLeg: [0.25, 0, 0],
        LeftFoot: [0.06, 0, 0],
        RightUpLeg: [-0.36, 0, -0.02],
        RightLeg: [1.08, 0, 0],
        RightFoot: [0.18, 0, 0],
      },
    },
    {
      t: 0.32,
      hipsDy: -0.04,
      bones: {
        ...relaxedArms({
          LeftArm: [-0.56, 0.1, -1.12],
          LeftForeArm: [-0.82, 0.1, -0.06],
          RightArm: [0.68, -0.12, 1.12],
          RightForeArm: [-0.95, -0.12, 0.06],
        }),
        Hips: [0.08, -0.14, -0.03],
        Spine: [0.14, 0.09, 0.02],
        Spine2: [0.12, 0.1, 0],
        Head: [-0.14, -0.04, 0],
        LeftUpLeg: [0.58, 0, 0.02],
        LeftLeg: [0.78, 0, 0],
        LeftFoot: [0.22, 0, 0],
        RightUpLeg: [-0.74, 0, -0.02],
        RightLeg: [0.34, 0, 0],
        RightFoot: [-0.15, 0, 0],
      },
    },
    {
      t: 0.48,
      hipsDy: 0.035,
      bones: {
        ...relaxedArms({
          LeftArm: [0.14, 0.08, -1.14],
          LeftForeArm: [-0.9, 0.1, -0.06],
          RightArm: [0.14, -0.08, 1.14],
          RightForeArm: [-0.9, -0.1, 0.06],
        }),
        Hips: [0.06, 0, 0.02],
        Spine: [0.12, 0, 0],
        Spine2: [0.1, 0, 0],
        Head: [-0.12, 0, 0],
        LeftUpLeg: [-0.36, 0, 0.02],
        LeftLeg: [1.08, 0, 0],
        LeftFoot: [0.18, 0, 0],
        RightUpLeg: [-0.15, 0, -0.02],
        RightLeg: [0.25, 0, 0],
        RightFoot: [0.06, 0, 0],
      },
    },
    {
      t: 0.64,
      hipsDy: -0.04,
      bones: {
        ...relaxedArms({
          LeftArm: [0.68, 0.12, -1.12],
          LeftForeArm: [-0.95, 0.12, -0.06],
          RightArm: [-0.56, -0.1, 1.12],
          RightForeArm: [-0.82, -0.1, 0.06],
        }),
        Hips: [0.08, 0.14, 0.03],
        Spine: [0.14, -0.09, -0.02],
        Spine2: [0.12, -0.1, 0],
        Head: [-0.14, 0.04, 0],
        LeftUpLeg: [-0.74, 0, 0.02],
        LeftLeg: [0.34, 0, 0],
        LeftFoot: [-0.15, 0, 0],
        RightUpLeg: [0.58, 0, -0.02],
        RightLeg: [0.78, 0, 0],
        RightFoot: [0.22, 0, 0],
      },
    },
  ]);

  // 4. CROUCH (присед / скрытность / усталость)
  const crouch = buildClipFromPoses('Crouch', root, bonesByShort, restMap, [
    {
      t: 0.0,
      hipsDy: -0.32,
      bones: {
        ...relaxedArms({
          LeftArm: [-0.28, 0.18, -1.04],
          LeftForeArm: [-0.62, 0.1, -0.08],
          RightArm: [-0.32, -0.18, 1.04],
          RightForeArm: [-0.68, -0.1, 0.08],
        }),
        Hips: [0.12, 0.04, 0],
        Spine: [0.22, 0, 0],
        Spine2: [0.18, 0, 0],
        Head: [-0.32, 0, 0],
        LeftUpLeg: [-0.82, 0.08, 0.06],
        LeftLeg: [1.38, 0, 0],
        LeftFoot: [-0.46, 0, 0],
        RightUpLeg: [-0.72, -0.08, -0.06],
        RightLeg: [1.28, 0, 0],
        RightFoot: [-0.42, 0, 0],
      },
    },
    {
      t: 1.2,
      hipsDy: -0.34,
      bones: {
        ...relaxedArms({
          LeftArm: [-0.24, 0.16, -1.02],
          LeftForeArm: [-0.66, 0.1, -0.08],
          RightArm: [-0.28, -0.16, 1.02],
          RightForeArm: [-0.72, -0.1, 0.08],
        }),
        Hips: [0.14, 0.02, 0],
        Spine: [0.25, 0, 0],
        Spine2: [0.2, 0, 0],
        Head: [-0.34, -0.04, 0],
        LeftUpLeg: [-0.86, 0.08, 0.06],
        LeftLeg: [1.44, 0, 0],
        LeftFoot: [-0.48, 0, 0],
        RightUpLeg: [-0.76, -0.08, -0.06],
        RightLeg: [1.34, 0, 0],
        RightFoot: [-0.44, 0, 0],
      },
    },
    {
      t: 2.4,
      hipsDy: -0.32,
      bones: {
        ...relaxedArms({
          LeftArm: [-0.28, 0.18, -1.04],
          LeftForeArm: [-0.62, 0.1, -0.08],
          RightArm: [-0.32, -0.18, 1.04],
          RightForeArm: [-0.68, -0.1, 0.08],
        }),
        Hips: [0.12, 0.04, 0],
        Spine: [0.22, 0, 0],
        Spine2: [0.18, 0, 0],
        Head: [-0.32, 0, 0],
        LeftUpLeg: [-0.82, 0.08, 0.06],
        LeftLeg: [1.38, 0, 0],
        LeftFoot: [-0.46, 0, 0],
        RightUpLeg: [-0.72, -0.08, -0.06],
        RightLeg: [1.28, 0, 0],
        RightFoot: [-0.42, 0, 0],
      },
    },
  ]);

  // 5. ATTACK / CHOP (замах и рубящий/колющий удар правой рукой)
  const attack = buildClipFromPoses('Attack', root, bonesByShort, restMap, [
    {
      t: 0.0,
      hipsDy: 0.0,
      bones: {
        ...relaxedArms(),
        Spine: [0.04, 0, 0],
        Spine2: [0.04, 0, 0],
      },
    },
    {
      t: 0.14,
      hipsDy: -0.03,
      bones: {
        ...relaxedArms({
          RightShoulder: [-0.15, -0.18, -0.2],
          RightArm: [-1.45, -0.35, 0.45],
          RightForeArm: [-0.95, 0.1, 0.15],
          LeftArm: [-0.35, 0.2, -1.05],
          LeftForeArm: [-0.55, 0.1, 0],
        }),
        Hips: [0.02, -0.28, 0],
        Spine: [-0.06, -0.22, 0],
        Spine2: [-0.08, -0.25, 0],
        Head: [0.06, 0.35, 0],
        LeftUpLeg: [-0.14, 0.08, 0.04],
        LeftLeg: [0.22, 0, 0],
        RightUpLeg: [0.12, -0.08, -0.04],
        RightLeg: [0.16, 0, 0],
      },
    },
    {
      t: 0.28,
      hipsDy: -0.06,
      bones: {
        ...relaxedArms({
          RightShoulder: [0.15, 0.25, 0.1],
          RightArm: [-0.62, 0.65, 0.85],
          RightForeArm: [-0.28, -0.15, 0.1],
          LeftArm: [0.25, 0.15, -1.12],
          LeftForeArm: [-0.45, 0.1, 0],
        }),
        Hips: [0.06, 0.26, 0],
        Spine: [0.16, 0.2, 0],
        Spine2: [0.18, 0.24, 0],
        Head: [-0.12, -0.32, 0],
        LeftUpLeg: [-0.28, 0.06, 0.04],
        LeftLeg: [0.36, 0, 0],
        RightUpLeg: [0.18, -0.06, -0.04],
        RightLeg: [0.24, 0, 0],
      },
    },
    {
      t: 0.46,
      hipsDy: 0.0,
      bones: {
        ...relaxedArms(),
        Hips: [0, 0.03, 0],
        Spine: [0.02, 0, 0],
        Spine2: [0.02, 0, 0],
        Head: [0, 0, 0],
      },
    },
  ]);

  // 6. BOW AIM (прицеливание из лука — левая рука вытянута вперёд, правая тянет тетиву к щеке)
  const bowAim = buildClipFromPoses('BowAim', root, bonesByShort, restMap, [
    {
      t: 0.0,
      hipsDy: -0.04,
      bones: {
        LeftShoulder: [0, 0.12, 0.06],
        LeftArm: [-1.18, 0.55, -0.18],
        LeftForeArm: [-0.12, 0.15, 0],
        LeftHand: [0, 0, 0],
        RightShoulder: [0, -0.18, -0.06],
        RightArm: [-1.12, -0.78, 0.22],
        RightForeArm: [-1.45, -0.32, 0.1],
        RightHand: [0, 0.15, 0],
        Hips: [0.02, -0.42, 0],
        Spine: [0.04, -0.22, 0],
        Spine2: [0.04, -0.2, 0],
        Head: [-0.02, 0.72, 0.04],
        LeftUpLeg: [-0.16, 0.12, 0.08],
        LeftLeg: [0.24, 0, 0],
        RightUpLeg: [0.08, -0.12, -0.08],
        RightLeg: [0.18, 0, 0],
      },
    },
    {
      t: 1.4,
      hipsDy: -0.048,
      bones: {
        LeftShoulder: [0, 0.12, 0.05],
        LeftArm: [-1.20, 0.54, -0.17],
        LeftForeArm: [-0.12, 0.15, 0],
        LeftHand: [0, 0, 0],
        RightShoulder: [0, -0.2, -0.06],
        RightArm: [-1.14, -0.82, 0.22],
        RightForeArm: [-1.48, -0.34, 0.1],
        RightHand: [0, 0.15, 0],
        Hips: [0.02, -0.42, 0],
        Spine: [0.05, -0.22, 0],
        Spine2: [0.05, -0.21, 0],
        Head: [-0.02, 0.73, 0.05],
        LeftUpLeg: [-0.18, 0.12, 0.08],
        LeftLeg: [0.26, 0, 0],
        RightUpLeg: [0.08, -0.12, -0.08],
        RightLeg: [0.2, 0, 0],
      },
    },
    {
      t: 2.8,
      hipsDy: -0.04,
      bones: {
        LeftShoulder: [0, 0.12, 0.06],
        LeftArm: [-1.18, 0.55, -0.18],
        LeftForeArm: [-0.12, 0.15, 0],
        LeftHand: [0, 0, 0],
        RightShoulder: [0, -0.18, -0.06],
        RightArm: [-1.12, -0.78, 0.22],
        RightForeArm: [-1.45, -0.32, 0.1],
        RightHand: [0, 0.15, 0],
        Hips: [0.02, -0.42, 0],
        Spine: [0.04, -0.22, 0],
        Spine2: [0.04, -0.2, 0],
        Head: [-0.02, 0.72, 0.04],
        LeftUpLeg: [-0.16, 0.12, 0.08],
        LeftLeg: [0.24, 0, 0],
        RightUpLeg: [0.08, -0.12, -0.08],
        RightLeg: [0.18, 0, 0],
      },
    },
  ]);

  // 7. GATHER / PICKUP (наклон, подбор с земли)
  const gather = buildClipFromPoses('Gather', root, bonesByShort, restMap, [
    {
      t: 0.0,
      hipsDy: 0.0,
      bones: { ...relaxedArms() },
    },
    {
      t: 0.2,
      hipsDy: -0.26,
      bones: {
        ...relaxedArms({
          RightArm: [-0.95, 0.18, 0.92],
          RightForeArm: [-0.25, -0.05, 0],
          LeftArm: [-0.45, 0.1, -1.08],
          LeftForeArm: [-0.55, 0.1, 0],
        }),
        Hips: [0.16, 0.08, 0],
        Spine: [0.34, 0.06, 0],
        Spine2: [0.28, 0.06, 0],
        Head: [-0.28, -0.06, 0],
        LeftUpLeg: [-0.72, 0.05, 0.04],
        LeftLeg: [1.18, 0, 0],
        LeftFoot: [-0.36, 0, 0],
        RightUpLeg: [-0.62, -0.05, -0.04],
        RightLeg: [1.05, 0, 0],
        RightFoot: [-0.32, 0, 0],
      },
    },
    {
      t: 0.44,
      hipsDy: 0.0,
      bones: { ...relaxedArms() },
    },
  ]);

  // 8. RAFT / PADDLE (балансировка и гребля на плоту)
  const raft = buildClipFromPoses('Raft', root, bonesByShort, restMap, [
    {
      t: 0.0,
      hipsDy: -0.06,
      bones: {
        ...relaxedArms({
          LeftArm: [-0.72, 0.28, -0.92],
          LeftForeArm: [-0.52, 0.15, 0],
          RightArm: [-0.88, -0.18, 0.92],
          RightForeArm: [-0.58, -0.12, 0],
        }),
        Hips: [0.05, 0.08, 0.02],
        Spine: [0.12, 0.08, 0],
        Spine2: [0.08, 0.1, 0],
        Head: [-0.08, -0.08, 0],
        LeftUpLeg: [-0.22, 0.08, 0.08],
        LeftLeg: [0.38, 0, 0],
        RightUpLeg: [-0.18, -0.08, -0.08],
        RightLeg: [0.32, 0, 0],
      },
    },
    {
      t: 0.55,
      hipsDy: -0.08,
      bones: {
        ...relaxedArms({
          LeftArm: [-0.42, 0.12, -1.04],
          LeftForeArm: [-0.72, 0.12, 0],
          RightArm: [-0.48, -0.28, 1.02],
          RightForeArm: [-0.78, -0.18, 0],
        }),
        Hips: [0.04, -0.1, -0.02],
        Spine: [0.05, -0.1, 0],
        Spine2: [0.04, -0.12, 0],
        Head: [-0.04, 0.1, 0],
        LeftUpLeg: [-0.26, 0.08, 0.08],
        LeftLeg: [0.44, 0, 0],
        RightUpLeg: [-0.22, -0.08, -0.08],
        RightLeg: [0.38, 0, 0],
      },
    },
    {
      t: 1.1,
      hipsDy: -0.06,
      bones: {
        ...relaxedArms({
          LeftArm: [-0.72, 0.28, -0.92],
          LeftForeArm: [-0.52, 0.15, 0],
          RightArm: [-0.88, -0.18, 0.92],
          RightForeArm: [-0.58, -0.12, 0],
        }),
        Hips: [0.05, 0.08, 0.02],
        Spine: [0.12, 0.08, 0],
        Spine2: [0.08, 0.1, 0],
        Head: [-0.08, -0.08, 0],
        LeftUpLeg: [-0.22, 0.08, 0.08],
        LeftLeg: [0.38, 0, 0],
        RightUpLeg: [-0.18, -0.08, -0.08],
        RightLeg: [0.32, 0, 0],
      },
    },
  ]);

  return [idle, walk, run, crouch, attack, bowAim, gather, raft];
}
