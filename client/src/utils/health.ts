
export function calculateBMI(weight: number, height: number) {

  const heightInMeters = height / 100;

  const bmi = weight / (heightInMeters * heightInMeters);

  return Number(bmi.toFixed(1));

}

export function getBMICategory(bmi: number) {

  if (bmi < 18.5) {
    return "underweight";
  }

  if (bmi >= 18.5 && bmi < 25) {
    return "normal";
  }

  if (bmi >= 25 && bmi < 30) {
    return "overweight";
  }

  return "obese";

}