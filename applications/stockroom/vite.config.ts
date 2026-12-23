import { pavlus } from "@pavlus/client/vite";
export default {
  plugins: [
    pavlus({
      types: true,
      applications: {
        onAnalysis(_, handlers) {
          if (process.env.PAVLUS_REPORT)
            console.table(
              handlers.map(({ owner, id, reads, writes }) => ({
                handler: owner + "." + id,
                reads: reads.join(", "),
                writes: writes.join(", "),
              })),
            );
        },
      },
    }),
  ],
};
