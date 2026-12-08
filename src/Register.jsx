import { useState } from "react";
import {
createUserWithEmailAndPassword,
updateProfile,
GoogleAuthProvider,
signInWithPopup,
} from "firebase/auth";

import { doc, setDoc, serverTimestamp } from "firebase/firestore";

import { auth, db } from "./firebase";

function Register() {
const [name, setName] = useState("");
const [email, setEmail] = useState("");
const [password, setPassword] = useState("");
const [message, setMessage] = useState("");

const handleRegister = async (e) => {
e.preventDefault();
setMessage("");

try {
  // Create account in Firebase Authentication
  const userCredential = await createUserWithEmailAndPassword(
    auth,
    email,
    password
  );

  const user = userCredential.user;

  // Save user's name in Firebase Authentication
  await updateProfile(user, {
    displayName: name,
  });

  // Save user information in Firestore
  await setDoc(doc(db, "users", user.uid), {
    name: name,
    email: user.email,
    uid: user.uid,
    createdAt: serverTimestamp(),
  });

  setMessage("Account created successfully! 🌱");
} catch (error) {
  setMessage(error.message);
}

};

const handleGoogleRegister = async () => {
setMessage("");

try {
  const provider = new GoogleAuthProvider();

  const userCredential = await signInWithPopup(auth, provider);
  const user = userCredential.user;

  // Save Google user information in Firestore
  await setDoc(
    doc(db, "users", user.uid),
    {
      name: user.displayName || "",
      email: user.email || "",
      uid: user.uid,
      createdAt: serverTimestamp(),
    },
    { merge: true }
  );

  setMessage("Google account connected successfully! 🌱");
} catch (error) {
  setMessage(error.message);
}

};

return (
<div>
<h1>🌱 LeafMedic</h1>
<h2>Create Account</h2>

  <form onSubmit={handleRegister}>
    <input
      type="text"
      placeholder="Your Name"
      value={name}
      onChange={(e) => setName(e.target.value)}
      required
    />

    <br />
    <br />

    <input
      type="email"
      placeholder="Email"
      value={email}
      onChange={(e) => setEmail(e.target.value)}
      required
    />

    <br />
    <br />

    <input
      type="password"
      placeholder="Password"
      value={password}
      onChange={(e) => setPassword(e.target.value)}
      required
    />

    <br />
    <br />

    <button type="submit">
      Create Account
    </button>
  </form>

  <br />

  <button onClick={handleGoogleRegister}>
    Continue with Google
  </button>

  {message && <p>{message}</p>}
</div>

);
}

export default Register;