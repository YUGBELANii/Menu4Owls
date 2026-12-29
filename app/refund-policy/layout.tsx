import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Refund & Order Policy | Owl'z Corner",
};

export default function RefundPolicyLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
