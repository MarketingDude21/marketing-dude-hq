import { describe, expect, it } from "vitest";
import { applyReading, classifyHeader, missingCoreFields, readColumns } from "./soi-column-reader";

function read(headers: string[], data: string[][]) {
  const rows = data.map((cells) => Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? ""])));
  const reading = readColumns(headers, rows);
  return { reading, result: applyReading(rows, reading) };
}
const std = (row: Record<string, string> | undefined, field: string) => row?.[`__std_${field}`];

describe("reading headers", () => {
  it("recognizes a field whatever sits in front of it", () => {
    expect(classifyHeader("Home Street").role).toBe("address");
    expect(classifyHeader("Mailing City").role).toBe("city");
    expect(classifyHeader("Home Postal Code").role).toBe("zip");
    expect(classifyHeader("DataZapp_Address").role).toBe("address");
    expect(classifyHeader("DataZapp_ADDRESS2").role).toBe("address_2");
    expect(classifyHeader("E-mail Address").role).toBe("email");
    expect(classifyHeader("FORMATTED_PHONE_phone").role).toBe("phone");
    expect(classifyHeader("FirstName").role).toBe("first_name");
  });

  it("does not mistake a column about a field for the field", () => {
    expect(classifyHeader("DataZapp_PHONE_TYPE").role).toBe("ignore");
    expect(classifyHeader("DataZapp_DoNotCall").role).toBe("ignore");
    expect(classifyHeader("DataZapp_ZIP_4").role).toBe("ignore");
    expect(classifyHeader("Company Name").role).toBe("extra");
    expect(classifyHeader("Spouse First Name").role).toBe("extra");
  });
});

describe("filling the standard columns", () => {
  it("uses whichever address column is filled in on each row", () => {
    const { result } = read(
      ["First Name", "Last Name", "address", "Home Street", "city", "Home City", "State", "Zip"],
      [
        ["Ann", "Lee", "", "12 Oak St", "", "Troy", "MI", "48083"],
        ["Bob", "Ray", "9 Elm Ave", "", "Novi", "", "MI", "48375"],
      ],
    );
    expect(std(result.rows[0], "address")).toBe("12 Oak St");
    expect(std(result.rows[0], "city")).toBe("Troy");
    expect(std(result.rows[1], "address")).toBe("9 Elm Ave");
    expect(result.mapping["address"]).toBe("__std_address");
  });

  it("fills a looked-up address only when the name matches the contact", () => {
    const headers = [
      "first_name",
      "last_name",
      "address",
      "city",
      "state",
      "phone",
      "DataZapp_First",
      "DataZapp_Last",
      "DataZapp_Address",
      "DataZapp_City",
      "DataZapp_State",
      "DataZapp_FIRST2",
      "DataZapp_LAST2",
      "DataZapp_EMAIL",
    ];
    const { reading, result } = read(headers, [
      ["Mike", "Khamo", "", "", "", "5862225103", "MICHAEL", "KHAMO", "1 Main St", "Macomb", "MI", "", "", "m@x.com"],
      ["Zake", "", "", "", "", "2489900186", "SUHAMA", "PUTRUS", "2 Side Rd", "Troy", "MI", "", "", "s@x.com"],
      ["Dave", "Hermiz", "", "", "", "2487888127", "CHRISTINA", "HERMIZ", "3 Hill Dr", "Novi", "MI", "David", "Hermiz", ""],
    ]);
    expect(reading.lookupBlocks).toEqual(["datazapp"]);
    expect(std(result.rows[0], "address")).toBe("1 Main St");
    expect(std(result.rows[0], "email")).toBe("m@x.com");
    expect(std(result.rows[1], "address")).toBe("");
    expect(std(result.rows[1], "email")).toBe("");
    expect(std(result.rows[1], "first_name")).toBe("Zake");
    expect(std(result.rows[2], "address")).toBe("3 Hill Dr");
    expect(result.lookup).toEqual({ rows: 3, matched: 2, held: 1 });
  });

  it("recognizes unlabelled columns by their contents and keeps the rest in Notes", () => {
    const { reading, result } = read(
      ["Name", "Col A", "Col B", "Tag"],
      [
        ["Ann Lee", "ann@x.com", "248-555-0101", "Past client"],
        ["Bob Ray", "bob@x.com", "248-555-0102", "Neighbor"],
        ["Cy Fox", "cy@x.com", "248-555-0103", ""],
      ],
    );
    expect(std(result.rows[0], "email")).toBe("ann@x.com");
    expect(std(result.rows[0], "phone")).toBe("248-555-0101");
    expect(std(result.rows[0], "notes")).toBe("Tag: Past client");
    expect(std(result.rows[2], "notes")).toBe("");
    expect(missingCoreFields(reading)).toEqual(["address", "city", "state", "zip"]);
  });
});
