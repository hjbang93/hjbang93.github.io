// Loads the body-tracking model on first use. Video frames never leave the device.
const LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';
let loading;
export function loadPose() {
  return loading ||= (async () => {
    const { PoseLandmarker, FilesetResolver } = await import(LIB + '/vision_bundle.mjs');
    const files = await FilesetResolver.forVisionTasks(LIB + '/wasm');
    const make = delegate => PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'IMAGE', numPoses: 1 });
    const model = await make('GPU').catch(() => make('CPU'));
    /** @returns 33 points in the canvas's own pixels, or null when nobody is found */
    return canvas => {
      const found = model.detect(canvas).landmarks[0];
      return found ? found.map(p => ({ x: p.x * canvas.width, y: p.y * canvas.height, visibility: p.visibility })) : null;
    };
  })().catch(e => { loading = null; throw e; });
}
