// Generated from GCS_Customer_Questionnaire (02 Dec 26): the segments, questions, wording and option lists, in the sheet's order.
export type QType = "text" | "choice" | "multi" | "yesno" | "amount" | "percent" | "years" | "number" | "month" | "auto" | "table";
export type QDef = { no: string; label: string; type: QType; options?: string[]; eg?: string; sub?: string };
export type SegDef = { no: number; title: string; subs: { id: string; title: string }[]; qs: QDef[] };

export const SEGMENTS: SegDef[] = [
 {
  "no": 1,
  "title": "Customer basic details",
  "subs": [],
  "qs": [
   {
    "no": "1.1",
    "label": "Full name of applicant (as per PAN)",
    "type": "text",
    "eg": "Rahul Sharma"
   },
   {
    "no": "1.2",
    "label": "Mobile number",
    "type": "text",
    "eg": "98200 12345"
   },
   {
    "no": "1.3",
    "label": "Email ID",
    "type": "text",
    "eg": "rahul@email.com"
   },
   {
    "no": "1.4",
    "label": "City",
    "type": "choice",
    "options": [
     "Mumbai",
     "Thane",
     "Navi Mumbai",
     "Pune",
     "Other"
    ]
   },
   {
    "no": "1.5",
    "label": "You are (applicant profile)",
    "type": "choice",
    "options": [
     "Salaried",
     "Proprietor",
     "Partner",
     "Director",
     "Professional",
     "NRI",
     "Other"
    ]
   },
   {
    "no": "1.6",
    "label": "Age of applicant (years)",
    "type": "number",
    "eg": "38"
   }
  ]
 },
 {
  "no": 2,
  "title": "Loan requirement",
  "subs": [],
  "qs": [
   {
    "no": "2.1",
    "label": "Loan product required",
    "type": "choice",
    "options": [
     "Home Loan (HL)",
     "Loan Against Property (LAP)",
     "Business Loan (BL)",
     "Personal Loan (PL)",
     "Working Capital",
     "OD",
     "CC",
     "Education Loan (EL)",
     "Auto Loan (AL)",
     "BT + Top-Up",
     "Lease Rental Discounting (LRD)",
     "Other"
    ]
   },
   {
    "no": "2.2",
    "label": "Loan amount required (₹)",
    "type": "amount",
    "eg": "7500000"
   },
   {
    "no": "2.3",
    "label": "Purpose or end use of loan",
    "type": "choice",
    "options": [
     "Property Purchase",
     "Business Expansion",
     "Working Capital",
     "BT + Top-Up",
     "Personal",
     "Other"
    ]
   },
   {
    "no": "2.4",
    "label": "Brief details of end use",
    "type": "text",
    "eg": "Purchase of 2 BHK flat in Thane"
   },
   {
    "no": "2.5",
    "label": "Customer's expected interest rate (ROI) (%)",
    "type": "percent",
    "eg": "9.00%"
   },
   {
    "no": "2.6",
    "label": "Preferred loan tenure (years)",
    "type": "years",
    "eg": "20"
   }
  ]
 },
 {
  "no": 3,
  "title": "Property details",
  "subs": [
   {
    "id": "3A",
    "title": "Resale Property"
   },
   {
    "id": "3B",
    "title": "Builder Purchase"
   },
   {
    "id": "3C",
    "title": "Self-Owned Property (LAP)"
   }
  ],
  "qs": [
   {
    "no": "3.1",
    "label": "Transaction type",
    "type": "choice",
    "options": [
     "Resale Property",
     "Builder Purchase",
     "Self-Owned Property (LAP)"
    ]
   },
   {
    "no": "3A.1",
    "label": "Property type",
    "type": "choice",
    "options": [
     "Flat",
     "Office",
     "Commercial",
     "Industrial",
     "Other"
    ],
    "sub": "3A"
   },
   {
    "no": "3A.2",
    "label": "Property location",
    "type": "text",
    "eg": "Kopri, Thane East",
    "sub": "3A"
   },
   {
    "no": "3A.3",
    "label": "Configuration",
    "type": "choice",
    "options": [
     "1 RK",
     "1 BHK",
     "2 BHK",
     "3 BHK",
     "Other"
    ],
    "sub": "3A"
   },
   {
    "no": "3A.4",
    "label": "Area (sq. ft.)",
    "type": "number",
    "eg": "650",
    "sub": "3A"
   },
   {
    "no": "3A.5",
    "label": "Area type",
    "type": "choice",
    "options": [
     "Carpet",
     "Built-Up"
    ],
    "sub": "3A"
   },
   {
    "no": "3A.6",
    "label": "Building name",
    "type": "text",
    "eg": "Sai Heights",
    "sub": "3A"
   },
   {
    "no": "3A.7",
    "label": "Total floors in building or tower",
    "type": "number",
    "eg": "22",
    "sub": "3A"
   },
   {
    "no": "3A.8",
    "label": "Customer's flat is on which floor",
    "type": "number",
    "eg": "9",
    "sub": "3A"
   },
   {
    "no": "3A.9",
    "label": "Token amount paid (₹)",
    "type": "amount",
    "eg": "200000",
    "sub": "3A"
   },
   {
    "no": "3A.10",
    "label": "Agreement Value (AV) (₹)",
    "type": "amount",
    "eg": "9000000",
    "sub": "3A"
   },
   {
    "no": "3A.11",
    "label": "Approx. Market Value (MV) (₹)",
    "type": "amount",
    "eg": "9500000",
    "sub": "3A"
   },
   {
    "no": "3A.12",
    "label": "Present owner(s) of the property",
    "type": "text",
    "eg": "Mr. Suresh Patil",
    "sub": "3A"
   },
   {
    "no": "3B.1",
    "label": "Property status",
    "type": "choice",
    "options": [
     "Ready to Move",
     "Under Construction"
    ],
    "sub": "3B"
   },
   {
    "no": "3B.2",
    "label": "Expected possession date",
    "type": "month",
    "eg": "Dec 2027",
    "sub": "3B"
   },
   {
    "no": "3B.3",
    "label": "Construction completed up to (floor, stage or %)",
    "type": "text",
    "eg": "12th floor slab (about 55%)",
    "sub": "3B"
   },
   {
    "no": "3B.4",
    "label": "Property type",
    "type": "choice",
    "options": [
     "Residential Flat",
     "Office",
     "Shop",
     "Commercial",
     "Industrial",
     "Other"
    ],
    "sub": "3B"
   },
   {
    "no": "3B.5",
    "label": "Project name",
    "type": "text",
    "eg": "Lodha Palava",
    "sub": "3B"
   },
   {
    "no": "3B.6",
    "label": "Builder name",
    "type": "text",
    "eg": "XYZ Developers",
    "sub": "3B"
   },
   {
    "no": "3B.7",
    "label": "Project location",
    "type": "text",
    "eg": "Dombivli East",
    "sub": "3B"
   },
   {
    "no": "3B.8",
    "label": "Configuration",
    "type": "choice",
    "options": [
     "1 RK",
     "1 BHK",
     "2 BHK",
     "3 BHK",
     "Other"
    ],
    "sub": "3B"
   },
   {
    "no": "3B.9",
    "label": "Area (sq. ft.)",
    "type": "number",
    "eg": "450",
    "sub": "3B"
   },
   {
    "no": "3B.10",
    "label": "Area type",
    "type": "choice",
    "options": [
     "Carpet",
     "Built-Up"
    ],
    "sub": "3B"
   },
   {
    "no": "3B.11",
    "label": "Total floors in tower",
    "type": "number",
    "eg": "30",
    "sub": "3B"
   },
   {
    "no": "3B.12",
    "label": "Customer's flat is on which floor",
    "type": "number",
    "eg": "14",
    "sub": "3B"
   },
   {
    "no": "3B.13",
    "label": "Token or OCR amount paid (₹)",
    "type": "amount",
    "eg": "300000",
    "sub": "3B"
   },
   {
    "no": "3B.14",
    "label": "Deal value or Agreement Value (AV) (₹)",
    "type": "amount",
    "eg": "7800000",
    "sub": "3B"
   },
   {
    "no": "3C.1",
    "label": "Property type",
    "type": "choice",
    "options": [
     "Residential Flat",
     "Commercial",
     "Industrial",
     "NA Land",
     "Other"
    ],
    "sub": "3C"
   },
   {
    "no": "3C.2",
    "label": "Property location",
    "type": "text",
    "eg": "Andheri East, Mumbai",
    "sub": "3C"
   },
   {
    "no": "3C.3",
    "label": "Area (sq. ft.)",
    "type": "number",
    "eg": "900",
    "sub": "3C"
   },
   {
    "no": "3C.4",
    "label": "Area type",
    "type": "choice",
    "options": [
     "Carpet",
     "Built-Up"
    ],
    "sub": "3C"
   },
   {
    "no": "3C.5",
    "label": "Property occupancy",
    "type": "choice",
    "options": [
     "Self-Occupied",
     "Rented",
     "Vacant"
    ],
    "sub": "3C"
   },
   {
    "no": "3C.6",
    "label": "Approx. Market Value (MV) (₹)",
    "type": "amount",
    "eg": "25000000",
    "sub": "3C"
   },
   {
    "no": "3C.7",
    "label": "Present owner(s) of the property",
    "type": "text",
    "eg": "Self and spouse",
    "sub": "3C"
   },
   {
    "no": "3C.8",
    "label": "Is there any existing loan or mortgage on this property?",
    "type": "yesno",
    "sub": "3C"
   }
  ]
 },
 {
  "no": 4,
  "title": "Income and occupation details",
  "subs": [
   {
    "id": "4A",
    "title": "Salaried"
   },
   {
    "id": "4B",
    "title": "Self-Employed or Business Owner or Professional"
   }
  ],
  "qs": [
   {
    "no": "4A.1",
    "label": "Company name",
    "type": "text",
    "eg": "Tata Consultancy Services",
    "sub": "4A"
   },
   {
    "no": "4A.2",
    "label": "Company constitution",
    "type": "choice",
    "options": [
     "Proprietorship",
     "Partnership",
     "Pvt Ltd",
     "Ltd",
     "Government",
     "PSU",
     "Other"
    ],
    "sub": "4A"
   },
   {
    "no": "4A.3",
    "label": "Designation",
    "type": "text",
    "eg": "Senior Manager",
    "sub": "4A"
   },
   {
    "no": "4A.4",
    "label": "Working with current company since (month and year)",
    "type": "month",
    "eg": "Apr 2019",
    "sub": "4A"
   },
   {
    "no": "4A.5",
    "label": "Gross monthly salary (₹)",
    "type": "amount",
    "eg": "120000",
    "sub": "4A"
   },
   {
    "no": "4A.6",
    "label": "Net monthly salary (₹)",
    "type": "amount",
    "eg": "98000",
    "sub": "4A"
   },
   {
    "no": "4A.7",
    "label": "How is the salary credited?",
    "type": "choice",
    "options": [
     "Bank Transfer",
     "Cash",
     "Part Bank",
     "Part Cash"
    ],
    "sub": "4A"
   },
   {
    "no": "4A.8",
    "label": "Working with the current company for less than 2 years?",
    "type": "yesno",
    "sub": "4A"
   },
   {
    "no": "4A.9",
    "label": "If Yes: previous company name",
    "type": "text",
    "sub": "4A"
   },
   {
    "no": "4A.10",
    "label": "If Yes: previous employment period or experience",
    "type": "text",
    "eg": "3 years 6 months",
    "sub": "4A"
   },
   {
    "no": "4A.11",
    "label": "If Yes: previous relieving or experience letter available?",
    "type": "yesno",
    "sub": "4A"
   },
   {
    "no": "4B.1",
    "label": "Business name",
    "type": "text",
    "eg": "Shree Traders",
    "sub": "4B"
   },
   {
    "no": "4B.2",
    "label": "Business constitution",
    "type": "choice",
    "options": [
     "Proprietorship",
     "Partnership",
     "LLP",
     "Pvt Ltd",
     "Ltd",
     "Other"
    ],
    "sub": "4B"
   },
   {
    "no": "4B.3",
    "label": "Nature of business",
    "type": "choice",
    "options": [
     "Trader",
     "Manufacturer",
     "Service Provider",
     "Contractor",
     "Wholesaler",
     "Distributor",
     "Retailer",
     "Professional",
     "Other"
    ],
    "sub": "4B"
   },
   {
    "no": "4B.4",
    "label": "If Professional: category",
    "type": "choice",
    "options": [
     "Doctor",
     "Chartered Accountant (CA)",
     "Architect",
     "Lawyer",
     "Other"
    ],
    "sub": "4B"
   },
   {
    "no": "4B.5",
    "label": "Brief business activity or profile",
    "type": "text",
    "eg": "Wholesale trading of electrical goods",
    "sub": "4B"
   },
   {
    "no": "4B.6",
    "label": "Business premises",
    "type": "choice",
    "options": [
     "Owned",
     "Rented"
    ],
    "sub": "4B"
   },
   {
    "no": "4B.7",
    "label": "Business or office location",
    "type": "text",
    "eg": "Dadar, Mumbai",
    "sub": "4B"
   },
   {
    "no": "4B.8",
    "label": "Factory or unit location (if any)",
    "type": "text",
    "eg": "Bhiwandi",
    "sub": "4B"
   },
   {
    "no": "4B.9",
    "label": "Business vintage: operating since (month and year)",
    "type": "month",
    "eg": "Jun 2015",
    "sub": "4B"
   },
   {
    "no": "4B.10",
    "label": "Number of staff or workers",
    "type": "number",
    "eg": "12",
    "sub": "4B"
   },
   {
    "no": "4B.11",
    "label": "Which bank accounts does the business have (Current or CC or OD) and how many?",
    "type": "text",
    "eg": "2 Current, 1 CC",
    "sub": "4B"
   }
  ]
 },
 {
  "no": 5,
  "title": "ITR, GST and financial details",
  "subs": [],
  "qs": [
   {
    "no": "5.1",
    "label": "Is GST applicable or registered?",
    "type": "yesno"
   },
   {
    "no": "5.2",
    "label": "If Yes: are the last 12 months' GSTR-3B available?",
    "type": "yesno"
   },
   {
    "no": "5.3",
    "label": "Do you file ITR?",
    "type": "yesno"
   },
   {
    "no": "5.4",
    "label": "If Yes: ITR filing since (year)",
    "type": "number",
    "eg": "2016"
   },
   {
    "no": "5.5",
    "label": "Are the financials or ITR audited?",
    "type": "choice",
    "options": [
     "Yes",
     "No",
     "Not Sure"
    ]
   },
   {
    "no": "5.6",
    "label": "Form 16 available?",
    "type": "yesno"
   },
   {
    "no": "5.7",
    "label": "Turnover, Net Profit, Depreciation and Bank Interest for the last 2 years",
    "type": "table"
   }
  ]
 },
 {
  "no": 6,
  "title": "Additional earning member or co-applicant income",
  "subs": [],
  "qs": [
   {
    "no": "6.1",
    "label": "Is there any additional earning member or co-applicant?",
    "type": "yesno"
   }
  ]
 },
 {
  "no": 7,
  "title": "Other existing properties of the customer",
  "subs": [],
  "qs": [
   {
    "no": "7.1",
    "label": "Does the customer own any other property?",
    "type": "yesno"
   }
  ]
 },
 {
  "no": 8,
  "title": "Additional rental income",
  "subs": [],
  "qs": [
   {
    "no": "8.1",
    "label": "Is there any additional rental income?",
    "type": "yesno"
   },
   {
    "no": "8.2",
    "label": "Total monthly rental income (added up from the table below)",
    "type": "auto"
   }
  ]
 },
 {
  "no": 9,
  "title": "Existing loans and monthly obligations",
  "subs": [],
  "qs": [
   {
    "no": "9.1",
    "label": "Does the customer have any running loans or EMIs?",
    "type": "yesno"
   },
   {
    "no": "9.2",
    "label": "Total monthly EMI (added up from the table below)",
    "type": "auto"
   },
   {
    "no": "9.3",
    "label": "Total current outstanding (added up from the table below)",
    "type": "auto"
   }
  ]
 },
 {
  "no": 10,
  "title": "Credit and CIBIL profile",
  "subs": [],
  "qs": [
   {
    "no": "10.1",
    "label": "Approx. CIBIL score",
    "type": "choice",
    "options": [
     "750+",
     "700–749",
     "650–699",
     "Below 650",
     "Don't Know"
    ]
   },
   {
    "no": "10.2",
    "label": "Any credit or repayment concern or issue?",
    "type": "yesno"
   },
   {
    "no": "10.3",
    "label": "If Yes: select all that apply",
    "type": "multi",
    "options": [
     "EMI Delay",
     "EMI Bounce",
     "Overdue",
     "Loan Settlement",
     "Write-Off",
     "Cheque Bounce",
     "Credit Card Overdue",
     "CIBIL Reporting Issue",
     "Other"
    ]
   },
   {
    "no": "10.4",
    "label": "Brief details of the concern or issue",
    "type": "text",
    "eg": "2 EMIs delayed in 2024, now regular"
   }
  ]
 },
 {
  "no": 11,
  "title": "Previous or current loan applications",
  "subs": [],
  "qs": [
   {
    "no": "11.1",
    "label": "Has the customer applied with any other bank or NBFC for this loan?",
    "type": "yesno"
   },
   {
    "no": "11.2",
    "label": "If Yes: bank or NBFC name",
    "type": "text",
    "eg": "ICICI Bank"
   },
   {
    "no": "11.3",
    "label": "Application status",
    "type": "choice",
    "options": [
     "Applied",
     "Under Process",
     "Approved",
     "Sanctioned",
     "Declined",
     "On Hold",
     "Withdrawn",
     "Other"
    ]
   },
   {
    "no": "11.4",
    "label": "Reason or remarks, if any",
    "type": "text",
    "eg": "Low CIBIL score"
   }
  ]
 },
 {
  "no": 12,
  "title": "Declaration and consent",
  "subs": [],
  "qs": [
   {
    "no": "12.1",
    "label": "Customer has confirmed the details are true and given consent to share them with banks or NBFCs and to check the credit report?",
    "type": "yesno"
   },
   {
    "no": "12.2",
    "label": "Date of consent",
    "type": "month",
    "eg": "02 Dec 2026"
   }
  ]
 },
 {
  "no": 13,
  "title": "For office use only (RM)",
  "subs": [],
  "qs": [
   {
    "no": "13.1",
    "label": "Lead source",
    "type": "choice",
    "options": [
     "Website",
     "Referral",
     "Walk-in",
     "Existing Customer",
     "Partner",
     "DSA",
     "Other"
    ]
   },
   {
    "no": "13.2",
    "label": "Date of enquiry",
    "type": "month",
    "eg": "02 Dec 2026"
   },
   {
    "no": "13.3",
    "label": "Relationship Manager name",
    "type": "text",
    "eg": "Amit Verma"
   },
   {
    "no": "13.4",
    "label": "CRM reference or Lead ID",
    "type": "text",
    "eg": "GCS-2026-00123"
   },
   {
    "no": "13.5",
    "label": "Lenders shortlisted",
    "type": "text",
    "eg": "HDFC Bank, Jio Credit"
   },
   {
    "no": "13.6",
    "label": "RM remarks",
    "type": "text",
    "eg": "Strong profile, check LTV for resale flat"
   }
  ]
 },
 {
  "no": 14,
  "title": "Lease rental discounting",
  "subs": [],
  "qs": [
   {
    "no": "14.1",
    "label": "Monthly rental income from the leased property (₹)",
    "type": "amount"
   },
   {
    "no": "14.2",
    "label": "Type of property leased",
    "type": "choice",
    "options": [
     "Office",
     "Shop or retail space",
     "Warehouse",
     "Mall or multi-tenant building",
     "Educational institute",
     "Hotel or service apartments",
     "Other"
    ]
   },
   {
    "no": "14.3",
    "label": "Property location",
    "type": "text"
   },
   {
    "no": "14.4",
    "label": "Name of the tenant",
    "type": "text"
   },
   {
    "no": "14.5",
    "label": "Is the tenant a company, government body or individual?",
    "type": "choice",
    "options": [
     "Company",
     "Government or PSU",
     "Individual",
     "More than one tenant",
     "Other"
    ]
   },
   {
    "no": "14.6",
    "label": "Is the lease agreement registered?",
    "type": "yesno"
   },
   {
    "no": "14.7",
    "label": "When does the lease expire? (month and year)",
    "type": "month"
   },
   {
    "no": "14.8",
    "label": "Remaining lease period (years)",
    "type": "years"
   },
   {
    "no": "14.9",
    "label": "Is rent credited directly into the customer's bank account?",
    "type": "yesno"
   },
   {
    "no": "14.10",
    "label": "Is the property already mortgaged?",
    "type": "yesno"
   },
   {
    "no": "14.11",
    "label": "Market value of the property (₹)",
    "type": "amount"
   }
  ]
 }
];
