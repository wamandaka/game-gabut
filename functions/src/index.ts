import { initializeApp } from 'firebase-admin/app';

initializeApp();

export { createRoom, startRoom, endRoom, leaveRoom, submitGameAction, markPlayerOffline } from './rooms';
export { setPresence, onPresenceLost } from './presence';
