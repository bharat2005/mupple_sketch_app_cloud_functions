const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { defineSecret } = require("firebase-functions/params");
const sgMail = require("@sendgrid/mail");
const admin = require("firebase-admin");
const { FieldPath, FieldValue } = require("firebase-admin/firestore");
admin.initializeApp();
const db = admin.firestore();

const SENDGRID_API_KEY = defineSecret("SENDGRID_API_KEY");

exports.sendOtp = onCall(
  { secrets: [SENDGRID_API_KEY] },
  async ({ data }, context) => {
    sgMail.setApiKey(SENDGRID_API_KEY.value());

    const email = data.email;
    const otp = Math.floor(100000 + Math.random() * 900000);
    const expiry = Date.now() + 10 * 60 * 1000;

    const otpRef = db.collection("collegesOtp").doc(email);
    await otpRef.set({
      otp: otp,
      expiry: expiry,
    });

    const msg = {
      from: "Mupple <verification@mupple.in>",
      to: email,
      subject: "Your Verification Code",
      text: `Hi,

Your Mupple verification code is:

👉 ${otp}

This code will be valid for the next 10 minutes.

If you didn't request this code, please ignore this email.

Thanks,  
The Mupple Team
`,
    };

    try {
      await sgMail.send(msg);
      return { success: true };
    } catch (e) {
      await otpRef.delete();
      throw new HttpsError("internal", "Failed to send otp");
    }
  }
);

exports.verifyOtp = onCall(async ({ data }, context) => {
  const otp = data.otp;
  const email = data.email;

  const otpDocRef = db.collection("collegesOtp").doc(email);
  const doc = await otpDocRef.get();

  if (!doc.exists) {
    throw new HttpsError("not-found", "No otp found for this email.");
  }

  const storedOtp = doc.data().otp;
  const expiry = doc.data().expiry;

  if (expiry < Date.now()) {
    await otpDocRef.delete();
    throw new HttpsError("deadline-exceeded", "Otp has expired.");
  }
  if (storedOtp != otp) {
    return { success: false };
  }
  await otpDocRef.delete();
  return { success: true };
});

exports.generateUserFeed = onSchedule("every 3 minutes", async (context) => {
  console.log("Starting feed generation...");

  //Get all Users
  const usersSnapShot = await db.collection("users").get();

  //When no users
  if (usersSnapShot.empty) {
    console.log("No users found, exiting funciton...");
    return null;
  }

  //Clean users data
  const allUsers = usersSnapShot.docs.map((doc) => ({
    id: doc.id,
    data: doc.data(),
  }));
  console.log(
    `Found ${allUsers.length} number of users. Starting feed generation...`
  );

  // Loop thorugh all users
  for (const userDoc of usersSnapShot.docs) {
    const userId = userDoc.id;
    const userData = userDoc.data();

    try {
      console.log(`Generating feed for ${userId} user.`);

      //Get Exclude Uids
      const excludeUids = await buildExcludeIds(userId);

      //Create Potential Caandidates
      const potentialCandidates = allUsers
        .filter((candidate) => candidate.id != userId)
        .filter((candidate) => !excludeUids.has(candidate.id))
        .filter((candidate) => candidate.data.college === userData.college)
        .filter((candidate) => candidate.data.gender !== userData.gender);

        console.log(`Gender Diff ${userData.gender} and ${potentialCandidates[0].data.gender}`)
        console.log(`College Diff ${userData.college} and ${potentialCandidates[0].data.college}`)

      console.log(
        `User ${userId} has ${potentialCandidates.length} potential candidates.`
      );

      //Clear Old feedQueue
      await clearFeedQueue(
        db.collection("users").doc(userId).collection("feedQueue")
      );

      //Refill the feedQueue
      const topCandidates = potentialCandidates.slice(0, 100);
      const batch = db.batch();
      const feedRef = db
        .collection("users")
        .doc(userId)
        .collection("feedQueue");

      topCandidates.forEach((candidate) => {
        const docRef = feedRef.doc(candidate.id);
        batch.set(docRef, {
          priority: Math.random(),
          addedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      });
      await batch.commit();
      console.log(`Wrote ${topCandidates.length} profiles for user ${userId}.`);
    } catch (e) {
      console.error(`Failed to generate feed for user ${userId}.`);
    }
  }

  console.log("Feed generation completed for all users.");
  return null;
});

const buildExcludeIds = async (currentUserUid) => {
  const excludeIds = new Set();

  //selfId
  excludeIds.add(currentUserUid);

  //OutGoingids
  const outGoingSnapShot = await db
    .collection("swipes")
    .where("swiperUid", "==", currentUserUid)
    .get();
  outGoingSnapShot.docs.forEach((doc) => excludeIds.add(doc.data().swipedUid));

  //MatchedIds
  const matchedSnapShot = await db
    .collection("matches")
    .where("users", "array-contains", currentUserUid)
    .get();
  matchedSnapShot.docs.forEach((doc) => {
    const matcherId = doc.data().users.find((uid) => uid != currentUserUid);
    if (matcherId) {
      excludeIds.add(matcherId);
    }
  });

  //AlredyRejectedIds
  const rejectedSnapShot = await db
    .collection("swipes")
    .where("swipedUid", "==", currentUserUid)
    .where("rejectionStatus", "==", "rejected")
    .get();
  rejectedSnapShot.docs.forEach((doc) => excludeIds.add(doc.data().swiperUid));

  return excludeIds;
};

const clearFeedQueue = async (userFeedRef) => {
  let snapShot;

  do {
    snapShot = await userFeedRef.limit(400).get();

    const batch = db.batch();

    snapShot.docs.forEach((doc) => {
      batch.delete(doc.ref);
    });
    await batch.commit();

  } while (!snapShot.empty);

};

exports.generateInitialFeed = onCall(async (context) => {
    try {
    if(!context.auth){
        throw new HttpsError('unauthenticated', "User is not authenticated.")
    }
    
    //Get fresh user
    const userSnapShot = await db.collection("users").doc(context.auth.uid).get();
    if(!userSnapShot.exists()){
        throw new HttpsError('not-found',"User Doc Profile not found.")
    }

    const userId = context.auth.uid
    const userData = userSnapShot.data();

    //Get all users
    const allUsersSnapShot = await db.collection("users").get()
    const allUsers = allUsersSnapShot.docs.map(item => ({id: item.id, data: item.data()}))
    const potentialCandidates = allUsers
        .filter((candidate) => candidate.id != userId)
        .filter((candidate) => candidate.data.college === userData.college)
        .filter((candidate) => candidate.data.gender !== userData.gender);



      //Fill the feedQueue
      const topCandidates = potentialCandidates.slice(0, 100);
      const batch = db.batch();
      const feedRef = db
        .collection("users")
        .doc(userId)
        .collection("feedQueue");

      topCandidates.forEach((candidate) => {
        const docRef = feedRef.doc(candidate.id);
        batch.set(docRef, {
          priority: Math.random(),
          addedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      });
      await batch.commit();
      
    } catch (e) {
        console.log("Error at generate inita feed", e)
        if(e instanceof HttpsError) throw e
        throw new HttpsError('internal', `${e.message}`)
    }
  
});
