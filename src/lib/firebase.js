// Firebase Configuration
import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";

// Replace with your Firebase config
const firebaseConfig = {
  apiKey: "AIzaSyAQU13880uL18DPPYU2DBm0-JVxD30H5js",
  authDomain: "pola-backend.firebaseapp.com",
  projectId: "pola-backend",
  storageBucket: "pola-backend.firebasestorage.app",
  messagingSenderId: "632464881519",
  appId: "1:632464881519:web:a7f6649c5101f0adfe9a9a",
  measurementId: "G-JJBD06QBT5",
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize services
export const db = getFirestore(app);
export const auth = getAuth(app);

export default app;
