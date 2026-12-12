import bcrypt from 'bcryptjs';
import { prisma } from '../src/config/prisma';
import { ensureProductionBootstrap } from '../src/config/bootstrap';

/**
 * Optional Sample/Demo Data Seeder.
 * Run explicitly with `npm run prisma:seed` to populate realistic business data
 * across all modules for evaluation or testing.
 */
async function seedDemoData() {
  await ensureProductionBootstrap();

  const existingClients = await prisma.client.count();
  if (existingClients > 0) {
    console.log('Database already contains client data; skipping demo seed.');
    return;
  }

  console.log('Seeding Omniverse Logix demo dataset...');

  // 1. Employees
  const emp1 = await prisma.employee.create({
    data: {
      employeeCode: 'OL-EMP-0001',
      fullName: 'Aarav Sharma',
      phone: '+91 98201 11223',
      email: 'aarav@omniverselogix.com',
      roleTitle: 'Senior Sales Executive',
      category: 'SALES_EXECUTIVE',
      department: 'Sales',
      employmentType: 'FULL_TIME',
      paymentStructure: 'SALARY_PLUS_COMMISSION',
      monthlySalary: 35000,
      commissionPercentage: 5,
    },
  });

  const emp2 = await prisma.employee.create({
    data: {
      employeeCode: 'OL-EMP-0002',
      fullName: 'Priya Nair',
      phone: '+91 98201 44556',
      email: 'priya@omniverselogix.com',
      roleTitle: 'Full Stack Lead Developer',
      category: 'FULL_STACK_DEVELOPER',
      department: 'Engineering',
      employmentType: 'FULL_TIME',
      paymentStructure: 'FIXED_SALARY',
      monthlySalary: 65000,
    },
  });

  const emp3 = await prisma.employee.create({
    data: {
      employeeCode: 'OL-EMP-0003',
      fullName: 'Rohan Verma',
      phone: '+91 98201 77889',
      email: 'rohan@omniverselogix.com',
      roleTitle: 'Digital Marketing Strategist',
      category: 'DIGITAL_MARKETER',
      department: 'Marketing',
      employmentType: 'FULL_TIME',
      paymentStructure: 'FIXED_SALARY',
      monthlySalary: 32000,
    },
  });

  // Create role-based user accounts for staff
  const staffPw = await bcrypt.hash('staff123', 10);
  await prisma.user.createMany({
    data: [
      {
        email: 'sales@omniverselogix.com',
        passwordHash: staffPw,
        fullName: emp1.fullName,
        role: 'SALES_MANAGER',
        employeeId: emp1.id,
      },
      {
        email: 'dev@omniverselogix.com',
        passwordHash: staffPw,
        fullName: emp2.fullName,
        role: 'DEVELOPER',
        employeeId: emp2.id,
      },
      {
        email: 'accountant@omniverselogix.com',
        passwordHash: staffPw,
        fullName: 'Meera Iyer',
        role: 'ACCOUNTANT',
      },
    ],
  });

  // 2. Products & Plans
  const jewelleryErp = await prisma.product.create({
    data: {
      code: 'OL-PRD-001',
      name: 'Jewellery ERP Suite',
      category: 'SOFTWARE',
      subCategory: 'JEWELLERY_ERP',
      description: 'Complete gold/diamond inventory, hallmarking, GST billing & girvi ledger ERP.',
      basePrice: 35000,
      gstRate: 18,
      defaultVersion: '4.2.0',
      plans: {
        create: [
          {
            name: 'STANDARD',
            displayName: 'Standard Edition',
            featuresJson: JSON.stringify(['GST Billing', 'Barcode Tagging', 'Stock Ledger', '1 User']),
            sellingPrice: 25000,
            gstRate: 18,
            durationDays: 365,
            billingCycle: 'YEARLY',
            renewalPrice: 8000,
          },
          {
            name: 'PRO',
            displayName: 'Pro Multi-Counter',
            featuresJson: JSON.stringify(['Multi-User', 'Karigar Management', 'WhatsApp Invoices', 'Cloud Backup']),
            sellingPrice: 45000,
            gstRate: 18,
            durationDays: 365,
            billingCycle: 'YEARLY',
            renewalPrice: 12000,
          },
        ],
      },
    },
    include: { plans: true },
  });

  const hotelPos = await prisma.product.create({
    data: {
      code: 'OL-PRD-002',
      name: 'Hotel & Restaurant POS',
      category: 'SOFTWARE',
      subCategory: 'HOTEL_POS',
      description: 'KOT, table management, Swiggy/Zomato sync and GST billing.',
      basePrice: 18000,
      gstRate: 18,
      defaultVersion: '3.1.0',
      plans: {
        create: [
          {
            name: 'PRO',
            displayName: 'Restaurant Pro',
            featuresJson: JSON.stringify(['KOT Printing', 'Table View', 'Inventory', 'QR Menu']),
            sellingPrice: 22000,
            gstRate: 18,
            durationDays: 365,
            billingCycle: 'YEARLY',
            renewalPrice: 6000,
          },
        ],
      },
    },
    include: { plans: true },
  });

  const medicalBilling = await prisma.product.create({
    data: {
      code: 'OL-PRD-003',
      name: 'Medical Store Billing Pro',
      category: 'SOFTWARE',
      subCategory: 'MEDICAL_BILLING',
      description: 'Batch & expiry alerts, Salt search, GST & distributor purchase import.',
      basePrice: 15000,
      gstRate: 18,
      defaultVersion: '2.8.0',
      plans: {
        create: [
          {
            name: 'BASIC',
            displayName: 'Pharmacy Starter',
            featuresJson: JSON.stringify(['Batch/Expiry Alerts', 'Fast POS', 'GST Reports']),
            sellingPrice: 15000,
            gstRate: 18,
            durationDays: 365,
            billingCycle: 'YEARLY',
            renewalPrice: 4500,
          },
        ],
      },
    },
    include: { plans: true },
  });

  const webDev = await prisma.product.create({
    data: {
      code: 'OL-PRD-004',
      name: 'E-Commerce Website & App',
      category: 'DIGITAL_SERVICE',
      subCategory: 'ECOMMERCE_WEBSITE',
      description: 'Custom responsive storefront with Razorpay/UPI & admin panel.',
      basePrice: 55000,
      gstRate: 18,
      defaultVersion: '1.0',
      plans: {
        create: [
          {
            name: 'BUSINESS',
            displayName: 'Business Launch',
            featuresJson: JSON.stringify(['Custom UI', 'Payment Gateway', 'SEO Setup', '1 Year Hosting']),
            sellingPrice: 55000,
            gstRate: 18,
            durationDays: 365,
            billingCycle: 'ONE_TIME',
            renewalPrice: 9000,
          },
        ],
      },
    },
    include: { plans: true },
  });

  // 3. Referral Partner & Marketing Campaign
  const partner = await prisma.referralPartner.create({
    data: {
      name: 'Suresh Kulkarni',
      shopName: 'Kulkarni IT & Printers',
      phone: '+91 98450 22334',
      email: 'suresh@kulkarniit.in',
      partnerType: 'SHOP_OWNER',
      defaultCommissionType: 'PERCENTAGE',
      defaultCommissionRate: 10,
    },
  });

  const campaign = await prisma.campaign.create({
    data: {
      campaignCode: 'OL-CMP-001',
      name: 'Karnataka Jewellery & Retail Expo',
      leadSource: 'GOOGLE_MAPS',
      budget: 25000,
      actualSpend: 18000,
      status: 'ACTIVE',
      targetCity: 'Bengaluru',
      targetCategory: 'JEWELLERY_SHOP',
    },
  });

  // 4. Clients & Leads
  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000);
  const daysAhead = (d: number) => new Date(now.getTime() + d * 86400000);

  const c1 = await prisma.client.create({
    data: {
      clientCode: 'OL-C-0001',
      companyName: 'Shree Lakshmi Jewellers',
      ownerName: 'Rajeshwari Shetty',
      contactPerson: 'Rajeshwari Shetty',
      primaryMobile: '+91 98451 10001',
      whatsappNumber: '+91 98451 10001',
      email: 'accounts@lakshmijewellers.in',
      gstin: '29AABCL1234D1Z2',
      city: 'Bengaluru',
      state: 'Karnataka',
      country: 'India',
      distanceKm: 6.5,
      locationType: 'SAME_CITY',
      marketScope: 'LOCAL',
      clientSize: 'MEDIUM',
      businessCategory: 'JEWELLERY_SHOP',
      isLead: false,
      status: 'CONVERTED_CUSTOMER',
      leadSource: 'REFERRAL',
      conversionDate: daysAgo(45),
      creditLimit: 100000,
      creditPeriodDays: 30,
      assignedSalespersonId: emp1.id,
      assignedDeveloperId: emp2.id,
      referralPartnerId: partner.id,
      campaignId: campaign.id,
    },
  });

  const c2 = await prisma.client.create({
    data: {
      clientCode: 'OL-C-0002',
      companyName: 'Royal Spice Grand Hotel',
      ownerName: 'Vikram Deshmukh',
      contactPerson: 'Vikram Deshmukh',
      primaryMobile: '+91 98220 20002',
      email: 'gm@royalspicehotel.com',
      gstin: '27AABCR5555E1Z1',
      city: 'Pune',
      state: 'Maharashtra',
      country: 'India',
      distanceKm: 840,
      locationType: 'OUT_OF_STATE',
      marketScope: 'DOMESTIC',
      clientSize: 'LARGE',
      businessCategory: 'HOTEL_RESTAURANT',
      isLead: false,
      status: 'CONVERTED_CUSTOMER',
      leadSource: 'WEBSITE',
      conversionDate: daysAgo(25),
      creditLimit: 80000,
      creditPeriodDays: 15,
      assignedSalespersonId: emp1.id,
      assignedDeveloperId: emp2.id,
    },
  });

  const c3 = await prisma.client.create({
    data: {
      clientCode: 'OL-C-0003',
      companyName: 'Apex Care Pharmacy & Diagnostics',
      ownerName: 'Dr. Anand Kulkarni',
      primaryMobile: '+91 99001 30003',
      email: 'apexcare@gmail.com',
      city: 'Mysuru',
      state: 'Karnataka',
      country: 'India',
      distanceKm: 145,
      locationType: 'NEARBY_CITY',
      marketScope: 'LOCAL',
      clientSize: 'SMALL',
      businessCategory: 'MEDICAL_STORE',
      isLead: false,
      status: 'CONVERTED_CUSTOMER',
      leadSource: 'GOOGLE_MAPS',
      conversionDate: daysAgo(15),
      creditLimit: 50000,
      creditPeriodDays: 15,
      assignedSalespersonId: emp1.id,
      campaignId: campaign.id,
    },
  });

  const l1 = await prisma.client.create({
    data: {
      clientCode: 'OL-C-0004',
      companyName: 'Deccan BuildTech Infra',
      ownerName: 'Mahesh Reddy',
      primaryMobile: '+91 97012 40004',
      city: 'Hyderabad',
      state: 'Telangana',
      country: 'India',
      locationType: 'OUT_OF_STATE',
      marketScope: 'DOMESTIC',
      clientSize: 'ENTERPRISE',
      businessCategory: 'CONSTRUCTION_COMPANY',
      isLead: true,
      status: 'QUOTATION_SENT',
      leadSource: 'LINKEDIN',
      assignedSalespersonId: emp1.id,
    },
  });

  const l2 = await prisma.client.create({
    data: {
      clientCode: 'OL-C-0005',
      companyName: 'Swarna Palace Jewellery',
      ownerName: 'Nitin Jain',
      primaryMobile: '+91 98111 50005',
      city: 'Bengaluru',
      state: 'Karnataka',
      country: 'India',
      locationType: 'SAME_CITY',
      marketScope: 'LOCAL',
      clientSize: 'MEDIUM',
      businessCategory: 'JEWELLERY_SHOP',
      isLead: true,
      status: 'DEMO_GIVEN',
      leadSource: 'GOOGLE_MAPS',
      assignedSalespersonId: emp1.id,
      campaignId: campaign.id,
    },
  });

  // 5. Client Software Allocations
  await prisma.clientSoftware.createMany({
    data: [
      {
        clientId: c1.id,
        productId: jewelleryErp.id,
        planId: jewelleryErp.plans[1].id,
        version: '4.2.0',
        planGiven: 'PRO',
        purchaseType: 'PAID',
        licenseType: 'YEARLY',
        activationDate: daysAgo(45),
        expiryDate: daysAhead(320),
        deviceCount: 4,
        userCount: 6,
        installationStatus: 'ACTIVE',
        maintenanceStatus: 'ACTIVE',
        assignedDeveloperId: emp2.id,
        sellingPrice: 45000,
      },
      {
        clientId: c2.id,
        productId: hotelPos.id,
        planId: hotelPos.plans[0].id,
        version: '3.1.0',
        planGiven: 'PRO',
        purchaseType: 'PAID',
        licenseType: 'YEARLY',
        activationDate: daysAgo(25),
        expiryDate: daysAhead(20),
        deviceCount: 3,
        userCount: 5,
        installationStatus: 'ACTIVE',
        maintenanceStatus: 'ACTIVE',
        assignedDeveloperId: emp2.id,
        sellingPrice: 22000,
      },
      {
        clientId: c3.id,
        productId: medicalBilling.id,
        planId: medicalBilling.plans[0].id,
        version: '2.8.0',
        planGiven: 'BASIC',
        purchaseType: 'PAID',
        licenseType: 'MONTHLY',
        activationDate: daysAgo(15),
        expiryDate: daysAhead(15),
        deviceCount: 2,
        userCount: 2,
        installationStatus: 'ACTIVE',
        maintenanceStatus: 'ACTIVE',
        assignedDeveloperId: emp2.id,
        sellingPrice: 1800,
      },
    ],
  });

  // 6. Quotation + Purchase Order + Invoices + Payments
  const q1 = await prisma.quotation.create({
    data: {
      quotationNumber: 'OL-Q-26-0001',
      clientId: l1.id,
      issueDate: daysAgo(5),
      expiryDate: daysAhead(25),
      status: 'SENT',
      currency: 'INR',
      subtotal: 55000,
      discountTotal: 5000,
      discountReason: 'Early closure discount',
      discountApprovedBy: 'Omniverse Owner',
      taxableAmount: 50000,
      isInterState: true,
      cgstTotal: 0,
      sgstTotal: 0,
      igstTotal: 9000,
      totalAmount: 59000,
      items: {
        create: [
          {
            productId: webDev.id,
            planId: webDev.plans[0].id,
            itemName: 'E-Commerce Website & App',
            planName: 'BUSINESS',
            quantity: 1,
            unitPrice: 55000,
            discountAmount: 5000,
            discountPercent: 9.09,
            taxableAmount: 50000,
            gstRate: 18,
            cgst: 0,
            sgst: 0,
            igst: 9000,
            totalAmount: 59000,
          },
        ],
      },
    },
  });

  const inv1 = await prisma.invoice.create({
    data: {
      invoiceNumber: 'OL-INV-26-0001',
      invoiceType: 'TAX_INVOICE',
      revenueCategory: 'SOFTWARE_SALES',
      clientId: c1.id,
      issueDate: daysAgo(40),
      dueDate: daysAgo(10),
      status: 'PAID',
      currency: 'INR',
      subtotal: 45000,
      discountTotal: 0,
      taxableAmount: 45000,
      isInterState: false,
      cgstTotal: 4050,
      sgstTotal: 4050,
      igstTotal: 0,
      totalAmount: 53100,
      paidAmount: 53100,
      balanceAmount: 0,
      items: {
        create: [
          {
            productId: jewelleryErp.id,
            itemName: 'Jewellery ERP Suite - Pro Multi-Counter',
            quantity: 1,
            unitPrice: 45000,
            taxableAmount: 45000,
            gstRate: 18,
            cgst: 4050,
            sgst: 4050,
            igst: 0,
            totalAmount: 53100,
          },
        ],
      },
    },
  });

  const inv2 = await prisma.invoice.create({
    data: {
      invoiceNumber: 'OL-INV-26-0002',
      invoiceType: 'TAX_INVOICE',
      revenueCategory: 'WEBSITE_DEVELOPMENT',
      clientId: c2.id,
      issueDate: daysAgo(20),
      dueDate: daysAgo(3),
      status: 'PARTIALLY_PAID',
      currency: 'INR',
      subtotal: 77000,
      discountTotal: 0,
      taxableAmount: 77000,
      isInterState: true,
      cgstTotal: 0,
      sgstTotal: 0,
      igstTotal: 13860,
      totalAmount: 90860,
      paidAmount: 50000,
      balanceAmount: 40860,
      items: {
        create: [
          {
            productId: hotelPos.id,
            itemName: 'Hotel & Restaurant POS - Restaurant Pro',
            quantity: 1,
            unitPrice: 22000,
            taxableAmount: 22000,
            gstRate: 18,
            cgst: 0,
            sgst: 0,
            igst: 3960,
            totalAmount: 25960,
          },
          {
            productId: webDev.id,
            itemName: 'E-Commerce Website & App',
            quantity: 1,
            unitPrice: 55000,
            taxableAmount: 55000,
            gstRate: 18,
            cgst: 0,
            sgst: 0,
            igst: 9900,
            totalAmount: 64900,
          },
        ],
      },
    },
  });

  await prisma.payment.createMany({
    data: [
      {
        receiptNumber: 'OL-REC-26-0001',
        clientId: c1.id,
        invoiceId: inv1.id,
        paymentDate: daysAgo(38),
        amount: 53100,
        paymentMode: 'UPI',
        referenceNumber: 'UPI-4321987654',
      },
      {
        receiptNumber: 'OL-REC-26-0002',
        clientId: c2.id,
        invoiceId: inv2.id,
        paymentDate: daysAgo(18),
        amount: 50000,
        paymentMode: 'NEFT',
        referenceNumber: 'NEFT-HDFC-998811',
      },
    ],
  });

  // 7. Purchase Order (separate customer PO number)
  const prj1 = await prisma.project.create({
    data: {
      projectCode: 'OL-PRJ-0001',
      name: 'Royal Spice Booking Portal & POS Integration',
      clientId: c2.id,
      productId: webDev.id,
      projectValue: 77000,
      startDate: daysAgo(20),
      deadline: daysAhead(14),
      projectManagerId: emp2.id,
      status: 'DEVELOPMENT',
      completionPercentage: 65,
      assignments: {
        create: [{ employeeId: emp2.id, roleInProject: 'Lead Full Stack Developer' }],
      },
      milestones: {
        create: [
          { title: 'UI/UX Wireframe Sign-off', isCompleted: true, completedAt: daysAgo(12) },
          { title: 'Payment Gateway & KOT Sync', isCompleted: false, dueDate: daysAhead(7) },
        ],
      },
      tasks: {
        create: [
          { title: 'Design menu & booking API', assignedToId: emp2.id, status: 'DONE', priority: 'HIGH' },
          { title: 'Integrate Razorpay UPI checkout', assignedToId: emp2.id, status: 'IN_PROGRESS', priority: 'HIGH' },
          { title: 'Deploy staging build for client review', assignedToId: emp2.id, status: 'TODO', priority: 'MEDIUM' },
        ],
      },
    },
  });

  await prisma.purchaseOrder.create({
    data: {
      poRecordId: 'OL-PO-26-0001',
      customerPoNumber: 'RSGH/2026/PO-884',
      clientId: c2.id,
      poDate: daysAgo(22),
      poValidityDate: daysAhead(40),
      quotationId: null,
      projectId: prj1.id,
      poAmount: 77000,
      gstAmount: 13860,
      totalAmount: 90860,
      status: 'IN_PROGRESS',
      items: {
        create: [
          {
            productId: webDev.id,
            itemName: 'E-Commerce & Booking Portal',
            quantity: 1,
            unitPrice: 55000,
            gstRate: 18,
            totalAmount: 64900,
          },
          {
            productId: hotelPos.id,
            itemName: 'Hotel POS Annual License',
            quantity: 1,
            unitPrice: 22000,
            gstRate: 18,
            totalAmount: 25960,
          },
        ],
      },
    },
  });

  // 8. Referral Commission & Expenses
  await prisma.commission.create({
    data: {
      commissionCode: 'OL-COM-26-0001',
      recipientType: 'REFERRAL_PARTNER',
      referralPartnerId: partner.id,
      clientId: c1.id,
      invoiceId: inv1.id,
      commissionType: 'PERCENTAGE',
      rate: 10,
      eligibleAmount: 45000,
      commissionAmount: 4500,
      status: 'ELIGIBLE',
      notes: '10% referral commission for Shree Lakshmi Jewellers',
    },
  });

  await prisma.expense.createMany({
    data: [
      {
        expenseCode: 'OL-EXP-26-0001',
        category: 'HOSTING',
        title: 'AWS & Cloud Server Cluster',
        amount: 4500,
        gstAmount: 810,
        totalAmount: 5310,
        expenseDate: daysAgo(10),
        paymentMode: 'BANK_TRANSFER',
        vendorName: 'Amazon Web Services',
        projectId: prj1.id,
      },
      {
        expenseCode: 'OL-EXP-26-0002',
        category: 'ADVERTISING',
        title: 'Google Maps & Meta Lead Ads',
        amount: 15254,
        gstAmount: 2746,
        totalAmount: 18000,
        expenseDate: daysAgo(12),
        paymentMode: 'UPI',
        vendorName: 'Google India',
        campaignId: campaign.id,
      },
      {
        expenseCode: 'OL-EXP-26-0003',
        category: 'OFFICE_EXPENSES',
        title: 'Co-working & Fiber Internet',
        amount: 12000,
        gstAmount: 0,
        totalAmount: 12000,
        expenseDate: daysAgo(8),
        paymentMode: 'NEFT',
        vendorName: 'WeWork Bengaluru',
      },
    ],
  });

  // 9. Follow-ups & Business Opportunity
  await prisma.followUp.createMany({
    data: [
      {
        clientId: l1.id,
        assignedToId: emp1.id,
        type: 'QUOTATION',
        title: 'Follow up on OL-Q-26-0001 E-Commerce quote',
        dueDate: daysAhead(1),
        priority: 'HIGH',
      },
      {
        clientId: l2.id,
        assignedToId: emp1.id,
        type: 'DEMO',
        title: 'Send Jewellery ERP barcode hardware quote',
        dueDate: daysAgo(1),
        priority: 'URGENT',
      },
    ],
  });

  await prisma.businessOpportunity.create({
    data: {
      title: 'Coimbatore Textile & Jewellery Cluster Expansion',
      industry: 'Jewellery & Retail',
      city: 'Coimbatore',
      state: 'Tamil Nadu',
      country: 'India',
      estimatedDealValue: 450000,
      estimatedAcquisitionCost: 35000,
      outreachStatus: 'RESEARCHING',
      notes: '15+ mid-size jewellery showrooms seeking GST + hallmark ERP.',
    },
  });

  console.log('Demo dataset seeded successfully.');
}

seedDemoData()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
