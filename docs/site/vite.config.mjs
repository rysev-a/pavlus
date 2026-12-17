import { pavlus } from "@pavlus/client/vite";
export default {
  plugins: [pavlus()],
  test: {
    include: [
      "compiler/tests/*.test.ts",
      "composition/tests/*.test.ts",
      "examples/**/*.test.ts",
    ],
  },
};
