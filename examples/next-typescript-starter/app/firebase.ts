import {cert, getApps, initializeApp} from 'firebase-admin/app';
import {authConfig} from '../config/server-config';

const initializeAdminApp = () => {
  if (!authConfig.serviceAccount) {
    return initializeApp();
  }

  // Don't use real credentials with Firebase Emulator https://firebase.google.com/docs/emulator-suite/connect_auth#admin_sdks
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    return initializeApp({
      projectId: authConfig.serviceAccount.projectId
    });
  }

  return initializeApp({
    credential: cert(authConfig.serviceAccount)
  });
};

export const getFirebaseAdminApp = () => {
  const apps = getApps();

  if (apps.length > 0) {
    return apps[0];
  }

  return initializeAdminApp();
};
