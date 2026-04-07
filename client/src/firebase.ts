import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";






const firebaseConfig = {
  apiKey: "AIzaSyCjutVlWHkGGXpvD5cmexIlcGomQyTKxr0",
  authDomain: "fitness-platform-5a7a5.firebaseapp.com",
  projectId: "fitness-platform-5a7a5",
  storageBucket: "fitness-platform-5a7a5.appspot.com",
  messagingSenderId: "354050845716",
  appId: "1:354050845716:web:1652ecd57595a44a9a0b01"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export default app;

