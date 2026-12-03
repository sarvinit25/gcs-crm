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
     "Micro LAP",
     "Secured DLOD",
     "Project Funding",
     "Micro Business Loan",
     "Unsecured DOD",
     "Professional Loan",
     "Private Funding",
     "CGTMSE Funding",
     "Machine Loan",
     "Bank Guarantee",
     "Letter of Credit",
     "Bill Discounting",
     "Education Infrastructure Loan",
     "Used Car Loan",
     "Car Refinance",
     "Commercial Vehicle Loan",
     "Loan Against Securities",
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
  "no": 14,
  "title": "Product-specific questions",
  "subs": [
   {
    "id": "14A",
    "title": "Lease rental discounting"
   },
   {
    "id": "14B",
    "title": "Home loan"
   },
   {
    "id": "14C",
    "title": "Balance transfer and top-up"
   },
   {
    "id": "14D",
    "title": "Loan against property"
   },
   {
    "id": "14E",
    "title": "Micro loan against property"
   },
   {
    "id": "14F",
    "title": "Secured drop-line overdraft (DLOD)"
   },
   {
    "id": "14G",
    "title": "Project funding"
   },
   {
    "id": "14H",
    "title": "Personal loan"
   },
   {
    "id": "14I",
    "title": "Business loan"
   },
   {
    "id": "14J",
    "title": "Micro business loan"
   },
   {
    "id": "14K",
    "title": "Unsecured drop-line overdraft (DOD)"
   },
   {
    "id": "14L",
    "title": "Professional loan"
   },
   {
    "id": "14M",
    "title": "Private funding"
   },
   {
    "id": "14N",
    "title": "CGTMSE funding"
   },
   {
    "id": "14O",
    "title": "Machine loan"
   },
   {
    "id": "14P",
    "title": "Working capital term loan"
   },
   {
    "id": "14Q",
    "title": "Cash credit (CC)"
   },
   {
    "id": "14R",
    "title": "Overdraft limit (OD)"
   },
   {
    "id": "14S",
    "title": "Bank guarantee (BG)"
   },
   {
    "id": "14T",
    "title": "Letter of credit (LC)"
   },
   {
    "id": "14U",
    "title": "Bill discounting"
   },
   {
    "id": "14V",
    "title": "Education loan"
   },
   {
    "id": "14W",
    "title": "Education infrastructure loan"
   },
   {
    "id": "14X",
    "title": "New car loan"
   },
   {
    "id": "14Y",
    "title": "Used car loan"
   },
   {
    "id": "14Z",
    "title": "Car refinance"
   },
   {
    "id": "14AA",
    "title": "Commercial vehicle loan"
   },
   {
    "id": "14AB",
    "title": "Loan against securities"
   }
  ],
  "qs": [
   {
    "no": "14.1",
    "label": "Monthly rental income from the leased property (₹)",
    "type": "amount",
    "sub": "14A"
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
    ],
    "sub": "14A"
   },
   {
    "no": "14.3",
    "label": "Property location",
    "type": "text",
    "sub": "14A"
   },
   {
    "no": "14.4",
    "label": "Name of the tenant",
    "type": "text",
    "sub": "14A"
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
    ],
    "sub": "14A"
   },
   {
    "no": "14.6",
    "label": "Is the lease agreement registered?",
    "type": "yesno",
    "sub": "14A"
   },
   {
    "no": "14.7",
    "label": "When does the lease expire? (month and year)",
    "type": "month",
    "sub": "14A"
   },
   {
    "no": "14.8",
    "label": "Remaining lease period (years)",
    "type": "years",
    "sub": "14A"
   },
   {
    "no": "14.9",
    "label": "Is rent credited directly into the customer's bank account?",
    "type": "yesno",
    "sub": "14A"
   },
   {
    "no": "14.10",
    "label": "Is the property already mortgaged?",
    "type": "yesno",
    "sub": "14A"
   },
   {
    "no": "14.11",
    "label": "Market value of the property (₹)",
    "type": "amount",
    "sub": "14A"
   },
   {
    "no": "14B.1",
    "label": "What is the home loan for?",
    "type": "choice",
    "options": [
     "Ready property purchase",
     "Under-construction property",
     "Resale property",
     "Plot purchase",
     "Construction on owned plot",
     "Home extension or renovation",
     "NRI home purchase"
    ],
    "sub": "14B"
   },
   {
    "no": "14C.1",
    "label": "Which existing loan is being transferred?",
    "type": "choice",
    "options": [
     "Home Loan",
     "LAP",
     "Business Loan",
     "Other secured loan"
    ],
    "sub": "14C"
   },
   {
    "no": "14C.2",
    "label": "How has the repayment history been?",
    "type": "choice",
    "options": [
     "Always on time",
     "Some delays",
     "Frequent delays"
    ],
    "sub": "14C"
   },
   {
    "no": "14C.3",
    "label": "Is there any overdue or pending EMI?",
    "type": "yesno",
    "sub": "14C"
   },
   {
    "no": "14C.4",
    "label": "Is an additional top-up required?",
    "type": "yesno",
    "sub": "14C"
   },
   {
    "no": "14C.5",
    "label": "If yes: top-up amount required (₹)",
    "type": "amount",
    "sub": "14C"
   },
   {
    "no": "14C.6",
    "label": "Are the latest loan statement and sanction letter available?",
    "type": "yesno",
    "sub": "14C"
   },
   {
    "no": "14C.7",
    "label": "For an OD or DLOD takeover: sanctioned limit, amount used, drawing power, available limit",
    "type": "text",
    "sub": "14C"
   },
   {
    "no": "14C.8",
    "label": "For an OD or DLOD takeover: interest debit, limit reduction schedule, renewal date, maturity",
    "type": "text",
    "sub": "14C"
   },
   {
    "no": "14D.1",
    "label": "Is the property jointly owned?",
    "type": "yesno",
    "sub": "14D"
   },
   {
    "no": "14E.1",
    "label": "Are bank statements or income proof available?",
    "type": "yesno",
    "sub": "14E"
   },
   {
    "no": "14F.1",
    "label": "Is this a fresh DLOD or a balance transfer?",
    "type": "choice",
    "options": [
     "Fresh",
     "Balance transfer"
    ],
    "sub": "14F"
   },
   {
    "no": "14F.2",
    "label": "Which bank currently provides the facility?",
    "type": "text",
    "sub": "14F"
   },
   {
    "no": "14F.3",
    "label": "Existing sanctioned DLOD limit (₹)",
    "type": "amount",
    "sub": "14F"
   },
   {
    "no": "14F.4",
    "label": "Current outstanding or utilised amount (₹)",
    "type": "amount",
    "sub": "14F"
   },
   {
    "no": "14F.5",
    "label": "Available drawing power (₹)",
    "type": "amount",
    "sub": "14F"
   },
   {
    "no": "14F.6",
    "label": "Current interest rate (%)",
    "type": "percent",
    "sub": "14F"
   },
   {
    "no": "14F.7",
    "label": "Monthly interest debit (₹)",
    "type": "amount",
    "sub": "14F"
   },
   {
    "no": "14F.8",
    "label": "Remaining tenure (years)",
    "type": "years",
    "sub": "14F"
   },
   {
    "no": "14F.9",
    "label": "Limit reduction schedule",
    "type": "text",
    "sub": "14F"
   },
   {
    "no": "14F.10",
    "label": "Renewal or maturity date (month and year)",
    "type": "month",
    "sub": "14F"
   },
   {
    "no": "14F.11",
    "label": "Are there any overdue amounts or irregularities?",
    "type": "yesno",
    "sub": "14F"
   },
   {
    "no": "14F.12",
    "label": "Monthly business cash flow (₹)",
    "type": "amount",
    "sub": "14F"
   },
   {
    "no": "14G.1",
    "label": "What type of project is it?",
    "type": "choice",
    "options": [
     "Residential",
     "Commercial",
     "Industrial",
     "Mixed use"
    ],
    "sub": "14G"
   },
   {
    "no": "14G.2",
    "label": "Project location",
    "type": "text",
    "sub": "14G"
   },
   {
    "no": "14G.3",
    "label": "Total estimated project cost (₹)",
    "type": "amount",
    "sub": "14G"
   },
   {
    "no": "14G.4",
    "label": "Current completion stage",
    "type": "text",
    "sub": "14G"
   },
   {
    "no": "14G.5",
    "label": "Is the land owned or being purchased?",
    "type": "choice",
    "options": [
     "Owned",
     "Being purchased"
    ],
    "sub": "14G"
   },
   {
    "no": "14G.6",
    "label": "Are the title documents clear?",
    "type": "yesno",
    "sub": "14G"
   },
   {
    "no": "14G.7",
    "label": "Are the development approvals in place?",
    "type": "yesno",
    "sub": "14G"
   },
   {
    "no": "14G.8",
    "label": "Is RERA registration done?",
    "type": "choice",
    "options": [
     "Yes",
     "No",
     "Not applicable"
    ],
    "sub": "14G"
   },
   {
    "no": "14G.9",
    "label": "Developer's experience",
    "type": "text",
    "sub": "14G"
   },
   {
    "no": "14G.10",
    "label": "Expected sales and collections",
    "type": "text",
    "sub": "14G"
   },
   {
    "no": "14G.11",
    "label": "Any existing project finance?",
    "type": "text",
    "sub": "14G"
   },
   {
    "no": "14G.12",
    "label": "Expected completion (month and year)",
    "type": "month",
    "sub": "14G"
   },
   {
    "no": "14H.1",
    "label": "How long have you been working? (years)",
    "type": "years",
    "sub": "14H"
   },
   {
    "no": "14I.1",
    "label": "Are audited financial statements available?",
    "type": "yesno",
    "sub": "14I"
   },
   {
    "no": "14I.2",
    "label": "Average monthly bank credit (₹)",
    "type": "amount",
    "sub": "14I"
   },
   {
    "no": "14I.3",
    "label": "Is collateral available if required?",
    "type": "yesno",
    "sub": "14I"
   },
   {
    "no": "14J.1",
    "label": "Approximate monthly sales (₹)",
    "type": "amount",
    "sub": "14J"
   },
   {
    "no": "14J.2",
    "label": "Is there a current account?",
    "type": "yesno",
    "sub": "14J"
   },
   {
    "no": "14J.3",
    "label": "Average monthly bank balance (₹)",
    "type": "amount",
    "sub": "14J"
   },
   {
    "no": "14K.1",
    "label": "Is this a fresh facility or a balance transfer?",
    "type": "choice",
    "options": [
     "Fresh",
     "Balance transfer"
    ],
    "sub": "14K"
   },
   {
    "no": "14K.2",
    "label": "Monthly banking turnover (₹)",
    "type": "amount",
    "sub": "14K"
   },
   {
    "no": "14K.3",
    "label": "Are audited financials available?",
    "type": "yesno",
    "sub": "14K"
   },
   {
    "no": "14K.4",
    "label": "Average bank balance (₹)",
    "type": "amount",
    "sub": "14K"
   },
   {
    "no": "14K.5",
    "label": "Expected use of the overdraft limit",
    "type": "text",
    "sub": "14K"
   },
   {
    "no": "14L.1",
    "label": "Qualification",
    "type": "text",
    "sub": "14L"
   },
   {
    "no": "14L.2",
    "label": "Is there a valid professional registration?",
    "type": "yesno",
    "sub": "14L"
   },
   {
    "no": "14L.3",
    "label": "Practising individually or through a firm?",
    "type": "choice",
    "options": [
     "Individually",
     "Through a firm"
    ],
    "sub": "14L"
   },
   {
    "no": "14L.4",
    "label": "Years of professional experience",
    "type": "years",
    "sub": "14L"
   },
   {
    "no": "14L.5",
    "label": "Annual professional income (₹)",
    "type": "amount",
    "sub": "14L"
   },
   {
    "no": "14M.1",
    "label": "Expected source of repayment",
    "type": "text",
    "sub": "14M"
   },
   {
    "no": "14M.2",
    "label": "Expected repayment date (month and year)",
    "type": "month",
    "sub": "14M"
   },
   {
    "no": "14M.3",
    "label": "Are post-dated cheques or other repayment arrangements available?",
    "type": "yesno",
    "sub": "14M"
   },
   {
    "no": "14M.4",
    "label": "Security or guarantee available",
    "type": "text",
    "sub": "14M"
   },
   {
    "no": "14N.1",
    "label": "Is the need for a term loan, working capital or both?",
    "type": "choice",
    "options": [
     "Term loan",
     "Working capital",
     "Both"
    ],
    "sub": "14N"
   },
   {
    "no": "14N.2",
    "label": "Are the last 2 to 3 years of financial statements available?",
    "type": "yesno",
    "sub": "14N"
   },
   {
    "no": "14N.3",
    "label": "Is any collateral already given to another lender?",
    "type": "yesno",
    "sub": "14N"
   },
   {
    "no": "14O.1",
    "label": "Machinery or equipment required",
    "type": "text",
    "sub": "14O"
   },
   {
    "no": "14O.2",
    "label": "New or used?",
    "type": "choice",
    "options": [
     "New",
     "Used"
    ],
    "sub": "14O"
   },
   {
    "no": "14O.3",
    "label": "Manufacturer name",
    "type": "text",
    "sub": "14O"
   },
   {
    "no": "14O.4",
    "label": "Is a quotation or proforma invoice available?",
    "type": "yesno",
    "sub": "14O"
   },
   {
    "no": "14O.5",
    "label": "Total equipment cost including GST (₹)",
    "type": "amount",
    "sub": "14O"
   },
   {
    "no": "14O.6",
    "label": "Own contribution (₹)",
    "type": "amount",
    "sub": "14O"
   },
   {
    "no": "14O.7",
    "label": "Bought in India or imported?",
    "type": "choice",
    "options": [
     "India",
     "Imported"
    ],
    "sub": "14O"
   },
   {
    "no": "14O.8",
    "label": "New purchase or refinance of existing equipment?",
    "type": "choice",
    "options": [
     "Purchase",
     "Refinance"
    ],
    "sub": "14O"
   },
   {
    "no": "14O.9",
    "label": "Is the equipment already hypothecated?",
    "type": "yesno",
    "sub": "14O"
   },
   {
    "no": "14P.1",
    "label": "Fresh working capital or regularisation of existing CC or OD?",
    "type": "choice",
    "options": [
     "Fresh working capital",
     "Regularisation of CC or OD"
    ],
    "sub": "14P"
   },
   {
    "no": "14P.2",
    "label": "Gross profit (₹)",
    "type": "amount",
    "sub": "14P"
   },
   {
    "no": "14P.3",
    "label": "Monthly business cash flow (₹)",
    "type": "amount",
    "sub": "14P"
   },
   {
    "no": "14P.4",
    "label": "Existing CC or OD limits (₹)",
    "type": "amount",
    "sub": "14P"
   },
   {
    "no": "14P.5",
    "label": "Amount utilised (₹)",
    "type": "amount",
    "sub": "14P"
   },
   {
    "no": "14P.6",
    "label": "Are audited financial statements available?",
    "type": "yesno",
    "sub": "14P"
   },
   {
    "no": "14P.7",
    "label": "Average monthly bank balance (₹)",
    "type": "amount",
    "sub": "14P"
   },
   {
    "no": "14Q.1",
    "label": "Fresh CC, enhancement or takeover?",
    "type": "choice",
    "options": [
     "Fresh",
     "Enhancement",
     "Takeover"
    ],
    "sub": "14Q"
   },
   {
    "no": "14Q.2",
    "label": "Projected annual turnover (₹)",
    "type": "amount",
    "sub": "14Q"
   },
   {
    "no": "14Q.3",
    "label": "Stock value (₹)",
    "type": "amount",
    "sub": "14Q"
   },
   {
    "no": "14Q.4",
    "label": "Outstanding debtors (₹)",
    "type": "amount",
    "sub": "14Q"
   },
   {
    "no": "14Q.5",
    "label": "Creditors (₹)",
    "type": "amount",
    "sub": "14Q"
   },
   {
    "no": "14Q.6",
    "label": "Is stock maintained regularly?",
    "type": "yesno",
    "sub": "14Q"
   },
   {
    "no": "14Q.7",
    "label": "Are monthly stock statements available?",
    "type": "yesno",
    "sub": "14Q"
   },
   {
    "no": "14Q.8",
    "label": "Existing CC or OD limits",
    "type": "text",
    "sub": "14Q"
   },
   {
    "no": "14Q.9",
    "label": "Which bank handles the business banking?",
    "type": "text",
    "sub": "14Q"
   },
   {
    "no": "14R.1",
    "label": "Fresh OD or takeover?",
    "type": "choice",
    "options": [
     "Fresh",
     "Takeover"
    ],
    "sub": "14R"
   },
   {
    "no": "14R.2",
    "label": "Facility against",
    "type": "choice",
    "options": [
     "Property",
     "Fixed deposit",
     "Securities",
     "No collateral"
    ],
    "sub": "14R"
   },
   {
    "no": "14R.3",
    "label": "Which bank holds the current account?",
    "type": "text",
    "sub": "14R"
   },
   {
    "no": "14R.4",
    "label": "Average monthly bank credit (₹)",
    "type": "amount",
    "sub": "14R"
   },
   {
    "no": "14R.5",
    "label": "Proposed source of repayment",
    "type": "text",
    "sub": "14R"
   },
   {
    "no": "14R.6",
    "label": "Property, FD or security value (₹)",
    "type": "amount",
    "sub": "14R"
   },
   {
    "no": "14S.1",
    "label": "Type of guarantee",
    "type": "choice",
    "options": [
     "Financial",
     "Performance",
     "Bid bond",
     "EMD",
     "Advance payment",
     "Security deposit"
    ],
    "sub": "14S"
   },
   {
    "no": "14S.2",
    "label": "Beneficiary",
    "type": "text",
    "sub": "14S"
   },
   {
    "no": "14S.3",
    "label": "Validity period",
    "type": "text",
    "sub": "14S"
   },
   {
    "no": "14S.4",
    "label": "Is a claim period required?",
    "type": "yesno",
    "sub": "14S"
   },
   {
    "no": "14S.5",
    "label": "Contract or tender value (₹)",
    "type": "amount",
    "sub": "14S"
   },
   {
    "no": "14S.6",
    "label": "Submission deadline",
    "type": "text",
    "sub": "14S"
   },
   {
    "no": "14S.7",
    "label": "Is cash margin available?",
    "type": "yesno",
    "sub": "14S"
   },
   {
    "no": "14S.8",
    "label": "Existing guarantee limit",
    "type": "text",
    "sub": "14S"
   },
   {
    "no": "14T.1",
    "label": "Inland or import LC?",
    "type": "choice",
    "options": [
     "Inland",
     "Import"
    ],
    "sub": "14T"
   },
   {
    "no": "14T.2",
    "label": "Beneficiary or supplier",
    "type": "text",
    "sub": "14T"
   },
   {
    "no": "14T.3",
    "label": "Goods or services being bought",
    "type": "text",
    "sub": "14T"
   },
   {
    "no": "14T.4",
    "label": "Sight or usance LC?",
    "type": "choice",
    "options": [
     "Sight",
     "Usance"
    ],
    "sub": "14T"
   },
   {
    "no": "14T.5",
    "label": "Usance period required",
    "type": "text",
    "sub": "14T"
   },
   {
    "no": "14T.6",
    "label": "Shipment or transaction value (₹)",
    "type": "amount",
    "sub": "14T"
   },
   {
    "no": "14T.7",
    "label": "Expected issue date",
    "type": "text",
    "sub": "14T"
   },
   {
    "no": "14T.8",
    "label": "Existing LC limit",
    "type": "text",
    "sub": "14T"
   },
   {
    "no": "14T.9",
    "label": "Is margin money available?",
    "type": "yesno",
    "sub": "14T"
   },
   {
    "no": "14U.1",
    "label": "Against sales invoices or bills?",
    "type": "choice",
    "options": [
     "Sales invoices",
     "Bills"
    ],
    "sub": "14U"
   },
   {
    "no": "14U.2",
    "label": "Major customers or debtors",
    "type": "text",
    "sub": "14U"
   },
   {
    "no": "14U.3",
    "label": "Average monthly billing (₹)",
    "type": "amount",
    "sub": "14U"
   },
   {
    "no": "14U.4",
    "label": "Average credit period",
    "type": "text",
    "sub": "14U"
   },
   {
    "no": "14U.5",
    "label": "Are invoices raised against confirmed purchase orders?",
    "type": "yesno",
    "sub": "14U"
   },
   {
    "no": "14U.6",
    "label": "Are invoices accepted by the buyer?",
    "type": "yesno",
    "sub": "14U"
   },
   {
    "no": "14U.7",
    "label": "Domestic or export receivables?",
    "type": "choice",
    "options": [
     "Domestic",
     "Export"
    ],
    "sub": "14U"
   },
   {
    "no": "14U.8",
    "label": "Usual payment cycle",
    "type": "text",
    "sub": "14U"
   },
   {
    "no": "14U.9",
    "label": "Existing invoice financing arrangement",
    "type": "text",
    "sub": "14U"
   },
   {
    "no": "14V.1",
    "label": "Course in India or abroad?",
    "type": "choice",
    "options": [
     "India",
     "Abroad"
    ],
    "sub": "14V"
   },
   {
    "no": "14V.2",
    "label": "Student's age (years)",
    "type": "number",
    "sub": "14V"
   },
   {
    "no": "14V.3",
    "label": "Course planned",
    "type": "text",
    "sub": "14V"
   },
   {
    "no": "14V.4",
    "label": "University or college",
    "type": "text",
    "sub": "14V"
   },
   {
    "no": "14V.5",
    "label": "Is admission confirmed?",
    "type": "yesno",
    "sub": "14V"
   },
   {
    "no": "14V.6",
    "label": "Total course fee (₹)",
    "type": "amount",
    "sub": "14V"
   },
   {
    "no": "14V.7",
    "label": "Course duration (years)",
    "type": "years",
    "sub": "14V"
   },
   {
    "no": "14V.8",
    "label": "Is collateral available if required?",
    "type": "yesno",
    "sub": "14V"
   },
   {
    "no": "14V.9",
    "label": "Expected admission date (month and year)",
    "type": "month",
    "sub": "14V"
   },
   {
    "no": "14W.1",
    "label": "Institution type",
    "type": "choice",
    "options": [
     "School",
     "College",
     "Other educational institution"
    ],
    "sub": "14W"
   },
   {
    "no": "14W.2",
    "label": "Institution name",
    "type": "text",
    "sub": "14W"
   },
   {
    "no": "14W.3",
    "label": "Legal constitution of the institution",
    "type": "text",
    "sub": "14W"
   },
   {
    "no": "14W.4",
    "label": "Years in operation",
    "type": "number",
    "sub": "14W"
   },
   {
    "no": "14W.5",
    "label": "Is it recognised or affiliated?",
    "type": "yesno",
    "sub": "14W"
   },
   {
    "no": "14W.6",
    "label": "Funding is for",
    "type": "choice",
    "options": [
     "New school construction",
     "Campus expansion",
     "Classrooms",
     "Laboratory or equipment",
     "Renovation",
     "Existing loan takeover"
    ],
    "sub": "14W"
   },
   {
    "no": "14W.7",
    "label": "Total project cost (₹)",
    "type": "amount",
    "sub": "14W"
   },
   {
    "no": "14W.8",
    "label": "Is the land owned or leased?",
    "type": "choice",
    "options": [
     "Owned",
     "Leased"
    ],
    "sub": "14W"
   },
   {
    "no": "14W.9",
    "label": "Is property collateral available?",
    "type": "yesno",
    "sub": "14W"
   },
   {
    "no": "14W.10",
    "label": "Annual fee collections or revenue (₹)",
    "type": "amount",
    "sub": "14W"
   },
   {
    "no": "14W.11",
    "label": "Are audited financial statements available?",
    "type": "yesno",
    "sub": "14W"
   },
   {
    "no": "14X.1",
    "label": "Car model",
    "type": "text",
    "sub": "14X"
   },
   {
    "no": "14X.2",
    "label": "Personal or commercial vehicle?",
    "type": "choice",
    "options": [
     "Personal",
     "Commercial"
    ],
    "sub": "14X"
   },
   {
    "no": "14X.3",
    "label": "On-road price (₹)",
    "type": "amount",
    "sub": "14X"
   },
   {
    "no": "14X.4",
    "label": "Dealer or showroom",
    "type": "text",
    "sub": "14X"
   },
   {
    "no": "14Y.1",
    "label": "Vehicle to be bought",
    "type": "text",
    "sub": "14Y"
   },
   {
    "no": "14Y.2",
    "label": "Manufacturing year",
    "type": "number",
    "sub": "14Y"
   },
   {
    "no": "14Y.3",
    "label": "Registration year",
    "type": "number",
    "sub": "14Y"
   },
   {
    "no": "14Y.4",
    "label": "Bought from a dealer or an individual?",
    "type": "choice",
    "options": [
     "Dealer",
     "Individual"
    ],
    "sub": "14Y"
   },
   {
    "no": "14Y.5",
    "label": "Purchase price (₹)",
    "type": "amount",
    "sub": "14Y"
   },
   {
    "no": "14Y.6",
    "label": "Where is the vehicle registered?",
    "type": "text",
    "sub": "14Y"
   },
   {
    "no": "14Y.7",
    "label": "Is there an existing loan on the vehicle?",
    "type": "yesno",
    "sub": "14Y"
   },
   {
    "no": "14Z.1",
    "label": "Is the car fully paid or on loan?",
    "type": "choice",
    "options": [
     "Fully paid",
     "On loan"
    ],
    "sub": "14Z"
   },
   {
    "no": "14Z.2",
    "label": "Vehicle make and model",
    "type": "text",
    "sub": "14Z"
   },
   {
    "no": "14Z.3",
    "label": "Manufacturing year",
    "type": "number",
    "sub": "14Z"
   },
   {
    "no": "14Z.4",
    "label": "Current market value (₹)",
    "type": "amount",
    "sub": "14Z"
   },
   {
    "no": "14Z.5",
    "label": "Outstanding loan amount (₹)",
    "type": "amount",
    "sub": "14Z"
   },
   {
    "no": "14Z.6",
    "label": "Which lender holds the car loan?",
    "type": "text",
    "sub": "14Z"
   },
   {
    "no": "14Z.7",
    "label": "Existing EMI and interest rate",
    "type": "text",
    "sub": "14Z"
   },
   {
    "no": "14Z.8",
    "label": "Registered owner",
    "type": "text",
    "sub": "14Z"
   },
   {
    "no": "14AA.1",
    "label": "New or used commercial vehicle?",
    "type": "choice",
    "options": [
     "New",
     "Used"
    ],
    "sub": "14AA"
   },
   {
    "no": "14AA.2",
    "label": "Type of vehicle",
    "type": "choice",
    "options": [
     "Heavy truck",
     "Light commercial vehicle",
     "Bus",
     "Tempo",
     "Tractor",
     "Other"
    ],
    "sub": "14AA"
   },
   {
    "no": "14AA.3",
    "label": "Vehicle make and model",
    "type": "text",
    "sub": "14AA"
   },
   {
    "no": "14AA.4",
    "label": "Vehicle cost (₹)",
    "type": "amount",
    "sub": "14AA"
   },
   {
    "no": "14AA.5",
    "label": "For own business or fleet expansion?",
    "type": "choice",
    "options": [
     "Own business",
     "Fleet expansion"
    ],
    "sub": "14AA"
   },
   {
    "no": "14AA.6",
    "label": "Vehicles currently owned",
    "type": "number",
    "sub": "14AA"
   },
   {
    "no": "14AB.1",
    "label": "Which assets are held?",
    "type": "choice",
    "options": [
     "Mutual funds",
     "Listed shares",
     "Bonds",
     "ETFs",
     "Other eligible securities"
    ],
    "sub": "14AB"
   },
   {
    "no": "14AB.2",
    "label": "Current portfolio value (₹)",
    "type": "amount",
    "sub": "14AB"
   },
   {
    "no": "14AB.3",
    "label": "Bank, demat or mutual fund platform holding them",
    "type": "text",
    "sub": "14AB"
   },
   {
    "no": "14AB.4",
    "label": "Short term or long term?",
    "type": "choice",
    "options": [
     "Short term",
     "Long term"
    ],
    "sub": "14AB"
   },
   {
    "no": "14AB.5",
    "label": "Preferred structure",
    "type": "choice",
    "options": [
     "Overdraft",
     "Term loan",
     "Other"
    ],
    "sub": "14AB"
   },
   {
    "no": "14AB.6",
    "label": "Held individually or jointly?",
    "type": "choice",
    "options": [
     "Individually",
     "Jointly"
    ],
    "sub": "14AB"
   },
   {
    "no": "14AB.7",
    "label": "Are the securities already pledged?",
    "type": "yesno",
    "sub": "14AB"
   },
   {
    "no": "14AB.8",
    "label": "Is a recent portfolio statement available?",
    "type": "yesno",
    "sub": "14AB"
   }
  ]
 }
];
