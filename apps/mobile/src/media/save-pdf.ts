/**
 * "Download" for a PDF made by the app. Android saves it in a folder the user
 * picks once (remembered from then on); iOS has no shared folder to write to,
 * so there it opens the share sheet, where "Save to Files" is.
 */
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

const PDF = "application/pdf";
const remembered = () => new File(Paths.document, "pdf-folder.txt");

export function sharePdf(file: File, title: string): Promise<void> {
  return Sharing.shareAsync(file.uri, { mimeType: PDF, UTI: "com.adobe.pdf", dialogTitle: title });
}

function writeInto(folder: Directory, file: File): string {
  // A second download gets its own name ("Song (1).pdf"): nothing is overwritten.
  folder.createFile(file.name, PDF).write(file.bytesSync());
  return folderName(folder);
}

/** "Documents/Songs" out of a picked folder's address. */
function folderName(folder: Directory): string {
  const last = decodeURIComponent(folder.uri).replace(/\/+$/, "").split(":").pop() ?? "";
  return last.split("/").slice(-2).join("/") || folder.name;
}

/** Saves the PDF; returns the folder's name, or null when cancelled or handed to the share sheet. */
export async function downloadPdf(file: File, title: string): Promise<string | null> {
  if (Platform.OS !== "android") {
    await sharePdf(file, title);
    return null;
  }
  const memo = remembered();
  if (memo.exists) {
    try {
      return writeInto(new Directory(memo.textSync()), file);
    } catch {
      // The folder is gone or access was taken back: ask again.
      memo.delete();
    }
  }
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch {
    return null; // cancelled
  }
  const name = writeInto(folder, file);
  memo.create({ overwrite: true });
  memo.write(folder.uri);
  return name;
}
