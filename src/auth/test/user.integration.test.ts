import {v4} from 'uuid';
import {getFirebaseAuth} from '../index.js';

const {
  FIREBASE_API_KEY,
  FIREBASE_PROJECT_ID,
  FIREBASE_ADMIN_CLIENT_EMAIL,
  FIREBASE_ADMIN_PRIVATE_KEY,
  FIREBASE_AUTH_TENANT_ID
} = process.env;

jest.setTimeout(30000);

// Each test uses a unique uid and email, so concurrent CI runs sharing the same Firebase project don't collide
const testEmail = (userId: string, name: string) =>
  `${name}-${userId}@next-firebase-auth-edge.github`;

describe('user integration test', () => {
  const scenarios = [
    {
      desc: 'single-tenant'
    },
    {
      desc: 'multi-tenant',
      tenantId: FIREBASE_AUTH_TENANT_ID
    }
  ];
  for (const {desc, tenantId} of scenarios) {
    describe(desc, () => {
      const {createUser, getUser, deleteUser, updateUser, listUsers} =
        getFirebaseAuth(
          {
            clientEmail: FIREBASE_ADMIN_CLIENT_EMAIL!,
            privateKey: FIREBASE_ADMIN_PRIVATE_KEY!.replace(/\\n/g, '\n'),
            projectId: FIREBASE_PROJECT_ID!
          },
          FIREBASE_API_KEY!,
          tenantId
        );

      let userId: string;

      beforeEach(() => {
        userId = v4();
      });

      afterEach(async () => {
        try {
          await deleteUser(userId);
          // eslint-disable-next-line no-empty
        } catch {}
      });

      it('should create user', async () => {
        const email = testEmail(userId, 'user-integration-test');

        await createUser({
          uid: userId,
          displayName: 'John Doe',
          email
        });

        expect(await getUser(userId)).toEqual(
          expect.objectContaining({
            displayName: 'John Doe',
            email,
            uid: userId,
            tenantId
          })
        );

        /**
         * Firebase returns list of all users in not defined order
         *
         * @TODO:
         * This test needs to be improved. Currently, Github Actions is using next-firebase-auth-edge-starter Firebase credentials for running tests.
         *
         * 1. Create separate Firebase credentials for local and test environment
         * 2. Add new test that covers listing of users with and without tenantId
         */
        const listUserResponse = await listUsers();

        expect(listUserResponse.users.length).toBeGreaterThan(0);
        expect(listUserResponse.users[0]).toEqual(
          expect.objectContaining({
            uid: expect.any(String)
          })
        );
      });

      it('should update user', async () => {
        const updatedEmail = testEmail(userId, 'john-smith');

        await createUser({
          uid: userId,
          displayName: 'John Doe',
          email: testEmail(userId, 'john-doe')
        });

        await updateUser(userId, {
          displayName: 'John Smith',
          email: updatedEmail
        });

        expect(await getUser(userId)).toEqual(
          expect.objectContaining({
            displayName: 'John Smith',
            email: updatedEmail,
            uid: userId,
            tenantId
          })
        );
      });
    });
  }

  it('should get user by email', async () => {
    const {createUser, getUser, getUserByEmail, deleteUser} = getFirebaseAuth(
      {
        clientEmail: FIREBASE_ADMIN_CLIENT_EMAIL!,
        privateKey: FIREBASE_ADMIN_PRIVATE_KEY!.replace(/\\n/g, '\n'),
        projectId: FIREBASE_PROJECT_ID!
      },
      FIREBASE_API_KEY!
    );
    const userId = v4();
    const email = testEmail(userId, 'john-doe');

    try {
      await createUser({
        uid: userId,
        displayName: 'John Doe',
        email,
        emailVerified: true
      });

      const user = await getUserByEmail(email);

      expect(await getUser(userId)).toEqual(user);
    } finally {
      try {
        await deleteUser(userId);
        // eslint-disable-next-line no-empty
      } catch {}
    }
  });
});
