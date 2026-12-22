export function blankShift() {
  return { title: "", limit: 0, names: [] as string[] };
}

type Shift = ReturnType<typeof blankShift>;
type Command =
  | { action: "create"; title: string; limit: number }
  | { action: "join" | "cancel"; name: string };

function normalize(text: unknown, max: number) {
  if (typeof text !== "string" || /[\uD800-\uDFFF]/u.test(text)) return "";
  const value = text.normalize("NFC").trim().replace(/\s+/g, " ");
  return value.length <= max ? value : "";
}

export function parse(action: string, input: unknown): Command | null {
  if (!input || typeof input !== "object") return null;
  if (action === "create" && "title" in input && "limit" in input) {
    const title = normalize(input.title, 80);
    const limit = input.limit;
    if (title && typeof limit === "number" && Number.isInteger(limit) && limit >= 1 && limit <= 24)
      return { action, title, limit };
  } else if ((action === "join" || action === "cancel") && "name" in input) {
    const name = normalize(input.name, 40);
    if (name) return { action, name };
  }
  return null;
}

export function decide(shift: Shift, command: Command) {
  if (command.action === "create") {
    if (shift.title) return { status: 409, error: "This link is already in use." };
    shift.title = command.title;
    shift.limit = command.limit;
    return { status: 201, shift };
  }
  if (!shift.title) return { status: 404, error: "Shift not found." };
  const index = shift.names.findIndex(n => n.toLowerCase() === command.name.toLowerCase());
  if (command.action === "cancel") {
    if (index >= 0) shift.names.splice(index, 1);
    return { status: 200, shift, message: index >= 0 ? "Signup cancelled." : "Name already absent." };
  }
  if (index >= 0) return { status: 200, shift, message: "This name is already signed up." };
  if (shift.names.length >= shift.limit) return { status: 409, shift, error: "This shift is full." };
  shift.names.push(command.name);
  return { status: 200, shift, message: "You're on the list!" };
}
