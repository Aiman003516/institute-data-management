// import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// src/firebase.ts
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getFunctions } from "firebase/functions";

const firebaseConfig = {
  apiKey: "AIzaSyBuaPS85FjkkghosLl-4WggiFg-ggNuerM",
  authDomain: "institute-management-sys-58b63.firebaseapp.com",
  projectId: "institute-management-sys-58b63",
  storageBucket: "institute-management-sys-58b63.firebasestorage.app",
  messagingSenderId: "25354497384",
  appId: "1:25354497384:web:e1e7c896f0794993853add",
  measurementId: "G-BK7MBP0ENJ"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
// export const functions = getFunctions(app);
export const functions = getFunctions(app, 'us-central1');

// Initialize Firebase


