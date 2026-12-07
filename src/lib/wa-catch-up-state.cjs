function getWaCatchUpState() {
  if (!globalThis.__ikaralWaCatchUpState) {
    globalThis.__ikaralWaCatchUpState = {
      attempts: new Map(),
      running: false,
    };
  }
  return globalThis.__ikaralWaCatchUpState;
}

function tryBeginWaCatchUp() {
  const state = getWaCatchUpState();
  if (state.running) return false;
  state.running = true;
  return true;
}

function endWaCatchUp() {
  getWaCatchUpState().running = false;
}

module.exports = { getWaCatchUpState, tryBeginWaCatchUp, endWaCatchUp };
