import { pavlus } from "@pavlus/client/vite";
export default {
  plugins: [pavlus()],
  test: {
    include: [
      "frontend/*.test.ts",
      "compiler/tests/*.test.ts",
      "composition/tests/*.test.ts",
      "examples/**/*.test.ts",
    ],
  },
};
