import { initializeApp } from "firebase/app";
import { getFirestore, collection, addDoc, serverTimestamp } from "firebase/firestore";
import firebaseConfig from "./firebase-applet-config.json";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

async function seedCRM() {
  const operators = [
    { name: "Aziza Karimova", activeLeads: 2, wonLeads: 5 },
    { name: "Doston Shokirov", activeLeads: 1, wonLeads: 8 },
    { name: "Sardor Ahmedov", activeLeads: 4, wonLeads: 2 }
  ];

  const leads = [
    {
      fullName: "Jasur Olimov",
      phone: "+998 90 123 45 67",
      address: "Toshkent sh., Chilonzor",
      dob: "1995-05-12",
      status: "new",
      platform: "facebook_form",
      source: "FB Ads - Summer 2024",
    },
    {
      fullName: "Anvar Karimov",
      phone: "+998 99 777 88 99",
      address: "Farg'ona sh.",
      dob: "1990-01-05",
      status: "won",
      platform: "telegram",
      source: "TG Bot - QR Code",
    }
  ];

  console.log("Seeding CRM data...");
  
  const opIds: string[] = [];
  for (const op of operators) {
    const docRef = await addDoc(collection(db, "operators"), op);
    opIds.push(docRef.id);
    console.log(`Added Operator: ${op.name}`);
  }

  for (const lead of leads) {
    await addDoc(collection(db, "leads"), {
      ...lead,
      operatorId: opIds[0],
      operatorName: operators[0].name,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    console.log(`Added Lead: ${lead.fullName}`);
  }
  
  console.log("Done!");
  process.exit(0);
}

seedCRM();
