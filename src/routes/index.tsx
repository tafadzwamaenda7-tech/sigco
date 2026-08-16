import { createFileRoute } from "@tanstack/react-router";
import { Terminal } from "@/components/terminal/Terminal";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "sigco · Smart-money trade signals" },
      {
        name: "description",
        content:
          "sigco — a smart-money trading terminal. Candles, order blocks, supply & demand, liquidity and signal entry, stop and target for FX and synthetic indices.",
      },
      { property: "og:title", content: "sigco · Smart-money trade signals" },
      {
        property: "og:description",
        content:
          "sigco — a smart-money trading terminal. Candles, order blocks, supply & demand, liquidity and signal entry, stop and target for FX and synthetic indices.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return <Terminal />;
}
