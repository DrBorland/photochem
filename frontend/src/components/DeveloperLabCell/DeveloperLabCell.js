// frontend/src/components/DeveloperLabCell/DeveloperLabCell.js
import KnowledgeLink from "../KnowledgeLink";
import { developerLabParts } from "../../utils/scanDisplay";

/**
 * Ячейка «Проявитель / лаборатория» в каталоге: и домашний проявитель, и
 * лаборатория ведут в соответствующий раздел базы знаний.
 */
const DeveloperLabCell = ({ item }) => {
  const { developer, dilution, labName } = developerLabParts(item);
  if (!developer) {
    if (item?.development_type === "lab" && (item.lab_name || "").trim()) {
      return <KnowledgeLink kind="lab" name={item.lab_name.trim()} />;
    }
    return labName || "—";
  }

  return (
    <>
      <KnowledgeLink kind="developer" name={developer} />
      {dilution ? ` ${dilution}` : ""}
    </>
  );
};

export default DeveloperLabCell;
