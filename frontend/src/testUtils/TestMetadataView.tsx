import { ComponentProps } from "react";
import MetadataView from "../components/MetadataView";

type Props = Omit<ComponentProps<typeof MetadataView>, "originalMetadata" | "isSending"> &
  Partial<Pick<ComponentProps<typeof MetadataView>, "originalMetadata" | "isSending">>;

export default function TestMetadataView({ originalMetadata = {}, isSending = false, ...props }: Props) {
  return <MetadataView {...props} originalMetadata={originalMetadata} isSending={isSending} />;
}
