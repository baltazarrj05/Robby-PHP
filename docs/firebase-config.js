// Firebase web app config (Firebase console → Project settings → Your apps).
// These values are not secret: access to your data is protected by firestore.rules.
export const firebaseConfig = {
  apiKey: 'AIzaSyC-xalNMyKiZtqGwLXXYrVb-XITKjNi5V0',
  authDomain: 'together-f1fae.firebaseapp.com',
  projectId: 'together-f1fae',
  storageBucket: 'together-f1fae.firebasestorage.app',
  messagingSenderId: '484966595355',
  appId: '1:484966595355:web:ae831c3c95040a8e3671be',
};

// Web Push key, so alerts reach your phones while the app is closed (optional, see README:
// Firebase console → Project settings → Cloud Messaging → Web Push certificates → Generate key pair).
// Leave it empty and alerts still work while the app is open.
export const vapidKey = 'BCuExkCqlWfcSc3Oy6X_OBYV6rookUepGfxRJUzlP7Yal3F_km9yh0GKrtf3uc-2pkR0mgqvo3MOAFYT4rRxZGg';
