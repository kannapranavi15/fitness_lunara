type Landmark = {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
};

type BodyFocusArea = "arms" | "midsection" | "lower_body" | "full_body";

type CircleMark = {
  area: BodyFocusArea;
  x: number; // normalized 0-1
  y: number; // normalized 0-1
  radius: number; // normalized 0-1
};

type BodyAnalysisResult = {
  focusAreas: BodyFocusArea[];
  summary: string;
  confidence: "low" | "medium";
  circles: CircleMark[];
};

function distance(a: Landmark, b: Landmark) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function valid(lm?: Landmark) {
  return !!lm && (lm.visibility === undefined || lm.visibility > 0.4);
}

export function analyzeBodyFromLandmarks(
  landmarks: Landmark[] | null
): BodyAnalysisResult {
  if (!landmarks) {
    return {
      focusAreas: ["full_body"],
      summary: "Pose could not be detected clearly from this image.",
      confidence: "low",
      circles: [],
    };
  }

  const leftShoulder = landmarks[11];
  const rightShoulder = landmarks[12];
  const leftHip = landmarks[23];
  const rightHip = landmarks[24];
  const leftElbow = landmarks[13];
  const rightElbow = landmarks[14];
  const leftKnee = landmarks[25];
  const rightKnee = landmarks[26];

  if (
    !valid(leftShoulder) ||
    !valid(rightShoulder) ||
    !valid(leftHip) ||
    !valid(rightHip)
  ) {
    return {
      focusAreas: ["full_body"],
      summary: "Body landmarks were not clear enough for analysis.",
      confidence: "low",
      circles: [],
    };
  }

  const shoulderWidth = distance(leftShoulder, rightShoulder);
  const hipWidth = distance(leftHip, rightHip);

  const shoulderMidX = (leftShoulder.x + rightShoulder.x) / 2;
  const shoulderMidY = (leftShoulder.y + rightShoulder.y) / 2;

  const hipMidX = (leftHip.x + rightHip.x) / 2;
  const hipMidY = (leftHip.y + rightHip.y) / 2;

  const torsoHeight = Math.abs(hipMidY - shoulderMidY);

  const focusAreas: BodyFocusArea[] = [];
  const circles: CircleMark[] = [];

  // Realistic rough rules only
  if (hipWidth > shoulderWidth * 1.05) {
    focusAreas.push("lower_body");
    circles.push({
      area: "lower_body",
      x: hipMidX,
      y: hipMidY + torsoHeight * 0.45,
      radius: 0.12,
    });
  }

  if (hipWidth >= shoulderWidth * 0.95 && hipWidth <= shoulderWidth * 1.1) {
    focusAreas.push("midsection");
    circles.push({
      area: "midsection",
      x: hipMidX,
      y: shoulderMidY + torsoHeight * 0.55,
      radius: 0.1,
    });
  }

  if (
    valid(leftElbow) &&
    valid(rightElbow) &&
    shoulderWidth > 0
  ) {
    focusAreas.push("arms");
    circles.push({
      area: "arms",
      x: leftElbow.x,
      y: leftElbow.y,
      radius: 0.06,
    });
    circles.push({
      area: "arms",
      x: rightElbow.x,
      y: rightElbow.y,
      radius: 0.06,
    });
  }

  if (focusAreas.length === 0) {
    focusAreas.push("full_body");
  }

  const uniqueFocusAreas = [...new Set(focusAreas)];

  return {
    focusAreas: uniqueFocusAreas,
    summary:
      uniqueFocusAreas.length > 0
        ? `Possible visual focus areas: ${uniqueFocusAreas.join(", ")}.`
        : "No clear focus area detected.",
    confidence: "medium",
    circles,
  };
}