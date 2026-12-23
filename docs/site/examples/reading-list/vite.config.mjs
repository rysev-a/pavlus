import { pavlus } from "@pavlus/client/vite";

export default {
  plugins: [pavlus()],
  server: {
    proxy: process.env.CATALOG_URL
      ? { "/books.json": process.env.CATALOG_URL }
      : undefined,
  },
};
