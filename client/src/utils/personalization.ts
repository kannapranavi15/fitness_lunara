export function getAgeWorkoutLevel(age:number){

  if(age < 18){
    return "light"
  }

  if(age >=18 && age <=40){
    return "normal"
  }

  return "lowImpact"

}