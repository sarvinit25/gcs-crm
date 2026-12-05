/**
 * The paid AI reader is used on its own only for papers whose figures go into the CAM. Everything else stays unread
 * until a person picks it. (Bank statements our own server can read cost nothing and are not affected.)
 */
export function neededForCam(category: string, fileName: string): boolean {
  const name = fileName.toLowerCase().replace(/[_-]+/g, " ");
  if (category === "Bank statement") return true;
  if (category === "Income proof") return !/acknowledg|\back\b|udin|appointment|employment/.test(name);
  if (category === "Sanction letter") return !/disburs|cheque|\blod\b|list of doc|foreclos|agreement/.test(name);
  if (category === "Business proof") return /gstr|gst (return|certificate|reg)|udyam|udyog/.test(name);
  if (category === "Property papers") return /(sale agreement|agreement for sale|\bsale deed|index ?(ii|2)\b|cost ?sheet)/.test(name);
  return false;
}
