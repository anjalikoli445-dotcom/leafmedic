import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyA_iTPbH7pAvP1nKR69TaRZru41_YiZAD0",
  authDomain: "leafmedic-ff536.firebaseapp.com",
  projectId: "leafmedic-ff536",
  storageBucket: "leafmedic-ff536.firebasestorage.app",
  messagingSenderId: "473881169732",
  appId: "1:473881169732:web:4d024a795c5ed098ca9111"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);