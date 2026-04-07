import { PoseLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";

let poseLandmarker: PoseLandmarker | null = null;

export async function getImagePoseLandmarks(imageUrl: string) {
  if (!poseLandmarker) {
    const vision = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm"
    );

    poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
      },
      runningMode: "IMAGE",
      numPoses: 1,
    });
  }

  const img = new Image();
  img.crossOrigin = "anonymous";

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Failed to load image"));
    img.src = imageUrl;
  });

  const result = poseLandmarker.detect(img);

  if (!result.landmarks || result.landmarks.length === 0) {
    return {
      imageWidth: img.width,
      imageHeight: img.height,
      landmarks: null,
    };
  }

  return {
    imageWidth: img.width,
    imageHeight: img.height,
    landmarks: result.landmarks[0],
  };
}