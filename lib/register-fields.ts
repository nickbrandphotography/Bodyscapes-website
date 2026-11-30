// The Fifty Pages of Shades artwork register's columns, from the "Artworks" sheet of
// Fifty-Pages-of-Shades-Artwork-Records.xlsx, with its Lists dropdowns (Bodyscapes renamed
// Fifty Pages of Shades; canvas / gallery-wrap options added to match the site).

export type FieldType = 'text' | 'textarea' | 'number' | 'date' | 'select';
export interface RegisterField { key: string; type: FieldType; options?: string[]; computed?: boolean }
export interface RegisterSection { title: string; fields: RegisterField[] }

export const registerSections: RegisterSection[] = [
  {
    "title": "Identification",
    "fields": [
      {
        "key": "Artwork ID",
        "type": "text"
      },
      {
        "key": "Title",
        "type": "text"
      },
      {
        "key": "Series / Collection",
        "type": "select",
        "options": [
          "Fifty Pages of Shades",
          "Abstract Forms",
          "Limited Editions",
          "Commissioned",
          "Other"
        ]
      },
      {
        "key": "Year",
        "type": "number"
      },
      {
        "key": "Date Created",
        "type": "date"
      }
    ]
  },
  {
    "title": "Artwork & Story",
    "fields": [
      {
        "key": "Description / Story",
        "type": "textarea"
      },
      {
        "key": "Concept / Inspiration",
        "type": "textarea"
      },
      {
        "key": "Location Shot",
        "type": "text"
      },
      {
        "key": "Model Release on File",
        "type": "select",
        "options": [
          "Yes",
          "No"
        ]
      }
    ]
  },
  {
    "title": "Production & Edition",
    "fields": [
      {
        "key": "Medium",
        "type": "select",
        "options": [
          "Photograph on canvas",
          "Archival Pigment Print",
          "Giclée Print",
          "C-Type Print",
          "Dye Sublimation on Metal",
          "Face-Mounted Acrylic",
          "Fine Art Photographic Print",
          "Other"
        ]
      },
      {
        "key": "Substrate / Paper",
        "type": "select",
        "options": [
          "Canvas",
          "Hahnemühle Photo Rag",
          "Canson Platine",
          "Ilford Gold Fibre",
          "Aluminium / Dibond",
          "Acrylic Face-Mount",
          "Brushed Metal",
          "Other"
        ]
      },
      {
        "key": "Print Lab / Process",
        "type": "text"
      },
      {
        "key": "Orientation",
        "type": "select",
        "options": [
          "Portrait",
          "Landscape",
          "Square",
          "Panoramic"
        ]
      },
      {
        "key": "Edition Type",
        "type": "select",
        "options": [
          "Limited Edition",
          "Open Edition",
          "Unique / 1 of 1",
          "Artist Proof"
        ]
      },
      {
        "key": "Edition Size",
        "type": "number"
      },
      {
        "key": "Artist Proofs (AP)",
        "type": "number"
      },
      {
        "key": "Standard Size WxH (cm)",
        "type": "text"
      },
      {
        "key": "Other Sizes Offered",
        "type": "textarea"
      },
      {
        "key": "Framing Options",
        "type": "select",
        "options": [
          "Gallery wrap (no frame)",
          "Unframed",
          "Float Frame - Black",
          "Float Frame - Oak",
          "Float Frame - White",
          "Box Frame",
          "Tray Frame",
          "Frameless Acrylic",
          "Custom"
        ]
      },
      {
        "key": "Signed",
        "type": "select",
        "options": [
          "Yes",
          "No"
        ]
      },
      {
        "key": "Certificate of Authenticity",
        "type": "select",
        "options": [
          "Yes",
          "No"
        ]
      }
    ]
  },
  {
    "title": "Pricing & Sales",
    "fields": [
      {
        "key": "Retail Price (AUD)",
        "type": "number"
      },
      {
        "key": "Currency",
        "type": "text"
      },
      {
        "key": "Production Cost / Print (AUD)",
        "type": "number"
      },
      {
        "key": "Framing Cost (AUD)",
        "type": "number"
      },
      {
        "key": "Total Cost (AUD)",
        "type": "number",
        "computed": true
      },
      {
        "key": "Status",
        "type": "select",
        "options": [
          "Available",
          "Reserved",
          "Sold Out",
          "Work in Progress",
          "Archived",
          "Not for Sale"
        ]
      },
      {
        "key": "Editions Sold",
        "type": "number"
      },
      {
        "key": "Editions Remaining",
        "type": "number",
        "computed": true
      },
      {
        "key": "Total Revenue (AUD)",
        "type": "number"
      }
    ]
  },
  {
    "title": "Files & Web",
    "fields": [
      {
        "key": "Hi-Res File / Filename",
        "type": "text"
      },
      {
        "key": "RAW File Location",
        "type": "text"
      },
      {
        "key": "Website Slug / URL",
        "type": "text"
      },
      {
        "key": "SEO Keywords / Tags",
        "type": "textarea"
      },
      {
        "key": "Copyright Holder",
        "type": "text"
      },
      {
        "key": "Notes",
        "type": "textarea"
      }
    ]
  },
  {
    "title": "Notes",
    "fields": [
      {
        "key": "Last Updated",
        "type": "text",
        "computed": true
      }
    ]
  }
];

export const registerFields: RegisterField[] = registerSections.flatMap(s => s.fields);
