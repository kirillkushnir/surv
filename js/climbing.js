export function createClimbSystem(ctx) {
  const {
    state,
    playerMesh,
    camera,
    world,
    clamp,
    showToast,
    gainSkill,
    syncPlayerVisuals,
    cancelFishing,
    onLootNest,
  } = ctx;

  const hud = document.getElementById('climb-hud');
  const btnDescend = document.getElementById('btn-descend');
  const btnLootNest = document.getElementById('btn-loot-nest');

  let active = null; // { tree, phase: 'up'|'perched'|'down', t, startX, startZ, perchX, perchZ, baseY, topY }

  function updateHud() {
    if (!hud) return;
    if (!active || active.phase === 'down') {
      hud.classList.add('hidden');
      return;
    }
    hud.classList.remove('hidden');
    if (btnLootNest) {
      const nest = active.tree.birdNest;
      if (active.phase === 'perched' && nest && nest.eggs > 0) {
        btnLootNest.textContent = `Забрать яйца (${nest.eggs})`;
        btnLootNest.classList.remove('hidden');
      } else {
        btnLootNest.classList.add('hidden');
      }
    }
  }

  if (btnDescend) {
    btnDescend.onclick = () => descend();
  }
  if (btnLootNest) {
    btnLootNest.onclick = () => {
      if (!active || active.phase !== 'perched') return;
      if (onLootNest) onLootNest(active.tree);
      updateHud();
    };
  }

  function startClimb(tree) {
    if (active) return;
    if (state.stats.stamina < 12) {
      showToast('Слишком мало сил, чтобы залезть на дерево');
      return;
    }
    if (state.fishing) cancelFishing();

    const dx = state.x - tree.x;
    const dz = state.z - tree.z;
    const dist = Math.hypot(dx, dz) || 1;
    const off = 0.42 * tree.scale;

    const perchX = tree.x + (dx / dist) * off;
    const perchZ = tree.z + (dz / dist) * off;
    const baseY = world.getHeightAt(state.x, state.z);
    const topY = world.getHeightAt(tree.x, tree.z) + 2.45 * tree.scale;

    state.stats.stamina = clamp(state.stats.stamina - 10);
    state.rotY = Math.atan2(tree.x - state.x, tree.z - state.z);

    active = {
      tree,
      phase: 'up',
      t: 0,
      startX: state.x,
      startZ: state.z,
      perchX,
      perchZ,
      baseY,
      topY,
    };

    gainSkill('fitness', 0.35);
    showToast('Ты лезешь на дерево — сверху лучше видно округу и безопасно от зверей');
    updateHud();
  }

  function descend(silent = false) {
    if (!active || active.phase === 'down') return;
    active.phase = 'down';
    active.t = 0;
    updateHud();
    if (!silent) showToast('Спускаешься на землю');
  }

  function forceExit() {
    if (!active) return;
    state.x = active.startX;
    state.z = active.startZ;
    playerMesh.position.set(state.x, world.getHeightAt(state.x, state.z), state.z);
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    active = null;
    updateHud();
    syncPlayerVisuals();
  }

  function update(dt, now) {
    if (!active) return false;
    const ud = playerMesh.userData;

    if (active.phase === 'up') {
      active.t += dt / 1.1;
      const p = Math.min(1, active.t);
      const ease = p * p * (3 - 2 * p);

      const x = active.startX + (active.perchX - active.startX) * ease;
      const z = active.startZ + (active.perchZ - active.startZ) * ease;
      const y = active.baseY + (active.topY - active.baseY) * ease;

      playerMesh.position.set(x, y, z);
      playerMesh.rotation.set(0, state.rotY, 0);

      const climbWave = Math.sin(p * Math.PI * 6);
      ud.armL.rotation.x = -1.6 + climbWave * 0.45;
      ud.armR.rotation.x = -1.6 - climbWave * 0.45;
      ud.legL.rotation.x = -0.5 - climbWave * 0.4;
      ud.legR.rotation.x = -0.5 + climbWave * 0.4;

      camera.zoom = 1 - ease * 0.32;
      camera.updateProjectionMatrix();

      if (p >= 1) {
        active.phase = 'perched';
        state.rotY = Math.atan2(active.perchX - active.tree.x, active.perchZ - active.tree.z);
        updateHud();
      }
    } else if (active.phase === 'perched') {
      const sway = Math.sin(now * 0.0022) * 0.03;
      playerMesh.position.set(active.perchX + sway, active.topY, active.perchZ);
      playerMesh.rotation.set(0, state.rotY, 0);

      ud.armL.rotation.x = -0.35;
      ud.armR.rotation.x = -0.35;
      ud.legL.rotation.x = -0.75;
      ud.legR.rotation.x = -0.75;

      // На дереве силы медленно восстанавливаются
      state.stats.stamina = clamp(state.stats.stamina + dt * 1.4);
      updateHud();
    } else if (active.phase === 'down') {
      active.t += dt / 0.85;
      const p = Math.min(1, active.t);
      const ease = p * p * (3 - 2 * p);

      const x = active.perchX + (active.startX - active.perchX) * ease;
      const z = active.perchZ + (active.startZ - active.perchZ) * ease;
      const y = active.topY + (active.baseY - active.topY) * ease;

      playerMesh.position.set(x, y, z);
      const climbWave = Math.sin(p * Math.PI * 5);
      ud.armL.rotation.x = -1.4 + climbWave * 0.35;
      ud.armR.rotation.x = -1.4 - climbWave * 0.35;
      ud.legL.rotation.x = -0.4 - climbWave * 0.35;
      ud.legR.rotation.x = -0.4 + climbWave * 0.35;

      camera.zoom = 0.68 + ease * 0.32;
      camera.updateProjectionMatrix();

      if (p >= 1) {
        state.x = active.startX;
        state.z = active.startZ;
        playerMesh.position.set(state.x, active.baseY, state.z);
        camera.zoom = 1;
        camera.updateProjectionMatrix();
        active = null;
        updateHud();
      }
    }
    return true;
  }

  return {
    isClimbing: () => active !== null,
    isPerched: () => active !== null && active.phase === 'perched',
    getTree: () => (active ? active.tree : null),
    startClimb,
    descend,
    forceExit,
    update,
  };
}