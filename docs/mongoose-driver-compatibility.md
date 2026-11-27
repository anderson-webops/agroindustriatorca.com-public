# Mongoose driver compatibility

The backend uses Mongoose 9.12.2 with a workspace-wide
[MongoDB 7.9.1](https://github.com/mongodb/node-mongodb-native/releases/tag/v7.9.1)
override while Mongoose declares a 7.8 driver. Both remain registry packages
subject to the existing dependency audits and signature checks.
The backend explicitly pins the same driver for the session store's peer.
The workspace override covers both consumers so dependency hoisting cannot
retain a second, older copy.

The pairing passed an isolated Node 26.13.1 check with synthetic MongoDB
9.0.8 for ordinary model and cursor behavior, reconnect, and encrypted
session writes, reads, touches and deletion. Require the site's full clean
locked install, session tests and exact runtime acceptance before release. Verify that
Mongoose and the session store use the patched driver. Remove the override
when a supported Mongoose release declares a patched driver and requalify.
