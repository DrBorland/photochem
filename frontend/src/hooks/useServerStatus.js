// frontend\src\hooks\useServerStatus.js
import { useSyncExternalStore } from "react";
import {
  getServerAvailable,
  subscribeServerStatus,
} from "../api/serverStatus";

export const useServerStatus = () =>
  useSyncExternalStore(subscribeServerStatus, getServerAvailable, () => true);