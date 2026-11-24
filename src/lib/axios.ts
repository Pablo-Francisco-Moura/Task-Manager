import { BASE_API_ROUTE } from "@/constants";
import axios from "axios";

const api = axios.create({
  baseURL: BASE_API_ROUTE,
  withCredentials: true,
});

export { api };
