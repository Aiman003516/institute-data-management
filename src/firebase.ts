// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
// import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";
// src/firebase.ts


// TODO: Replace the following with your app's Firebase project configuration
// This object should be copied from your Firebase project settings.


// Initialize Firebase

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyBuaPS85FjkkghosLl-4WggiFg-ggNuerM",
  authDomain: "institute-management-sys-58b63.firebaseapp.com",
  projectId: "institute-management-sys-58b63",
  storageBucket: "institute-management-sys-58b63.firebasestorage.app",
  messagingSenderId: "25354497384",
  appId: "1:25354497384:web:e1e7c896f0794993853add",
  measurementId: "G-BK7MBP0ENJ"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
// const analytics = getAnalytics(app);


// Initialize Firebase

// Initialize Cloud Firestore and get a reference to the service
const db = getFirestore(app);

// Initialize Firebase Authentication and get a reference to the service
const auth = getAuth(app);

export { db, auth };


// src/firebase.ts


// Initialize Firebase
