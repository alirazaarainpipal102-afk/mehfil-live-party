// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class LEn extends L {
  LEn([String locale = 'en']) : super(locale);

  @override
  String get appName => 'Mehfil Live Party';

  @override
  String get preview => 'PREVIEW';

  @override
  String get tagline => 'Your voice. Your people. Your mehfil.';

  @override
  String get errorGeneric => 'Something went wrong. Please try again.';

  @override
  String get errorSignIn => 'Please sign in again.';

  @override
  String get errorNotAllowed => 'You are not allowed to do this.';

  @override
  String get errorSlowDown => 'Too many attempts. Please wait a moment.';

  @override
  String get errorUnavailable => 'This is not available right now.';

  @override
  String get errorNotFound => 'Not found.';

  @override
  String get errorAlready => 'This was already done.';

  @override
  String get errorInput => 'Please check what you entered.';

  @override
  String get errorNotNow => 'This cannot be done right now.';

  @override
  String get cancel => 'Cancel';

  @override
  String get confirm => 'Confirm';

  @override
  String get retry => 'Try again';

  @override
  String get back => 'Go back';

  @override
  String get save => 'Save';

  @override
  String get saved => 'Saved';

  @override
  String get done => 'Done';

  @override
  String get delete => 'Delete';

  @override
  String get remove => 'Remove';

  @override
  String get send => 'Send';

  @override
  String get sent => 'Sent';

  @override
  String get more => 'More';

  @override
  String get all => 'All';

  @override
  String get search => 'Search';

  @override
  String get accept => 'Accept';

  @override
  String get decline => 'Decline';

  @override
  String get approve => 'Approve';

  @override
  String get reject => 'Reject';

  @override
  String get dismiss => 'Dismiss';

  @override
  String get reason => 'Reason';

  @override
  String get note => 'Note';

  @override
  String get amount => 'Amount';

  @override
  String get cost => 'Cost';

  @override
  String get price => 'Price';

  @override
  String get history => 'History';

  @override
  String get advanced => 'Advanced';

  @override
  String get online => 'Online';

  @override
  String get offline => 'Offline';

  @override
  String get phoneNumber => 'Phone number';

  @override
  String get invalidPhone => 'Enter a valid phone number.';

  @override
  String get sendCode => 'Send code';

  @override
  String codeSentTo(String value) {
    return 'We sent a code to $value';
  }

  @override
  String get verify => 'Verify';

  @override
  String get changeNumber => 'Change number';

  @override
  String get googleSignIn => 'Continue with Google';

  @override
  String get agreeTerms => 'I am 18 or older and agree to the Terms, Privacy Policy and Community Rules.';

  @override
  String get accountSuspended => 'This account is suspended. Contact support if you think this is a mistake.';

  @override
  String get signOut => 'Sign out';

  @override
  String get home => 'Home';

  @override
  String get moments => 'Moments';

  @override
  String get messages => 'Messages';

  @override
  String get me => 'Me';

  @override
  String get createRoom => 'Create room';

  @override
  String get yourRoom => 'Your room is open';

  @override
  String get openRoom => 'Enter room';

  @override
  String get searchRooms => 'Room name or ID';

  @override
  String get searchHint => 'Search by the start of a room name, or its ID';

  @override
  String get recommended => 'Recommended for you';

  @override
  String get popular => 'Popular rooms';

  @override
  String get noRooms => 'No rooms here yet. Start the first mehfil.';

  @override
  String get catMusic => 'Music';

  @override
  String get catGame => 'Games';

  @override
  String get catPoetry => 'Poetry';

  @override
  String get catFriendship => 'Friendship';

  @override
  String get catFunny => 'Funny';

  @override
  String get catFamily => 'Family';

  @override
  String get category => 'Category';

  @override
  String get privacy => 'Who can join';

  @override
  String get public => 'Everyone';

  @override
  String get password => 'Password';

  @override
  String get inviteOnly => 'Invite only';

  @override
  String get passwordRule => 'Password, 4 to 20 characters';

  @override
  String get roomPassword => 'Room password';

  @override
  String get roomTitle => 'Room name';

  @override
  String get micSeats => 'Mic seats';

  @override
  String get startMehfil => 'Start mehfil';

  @override
  String get rankings => 'Rankings';

  @override
  String get topGifters => 'Top Rich';

  @override
  String get topHosts => 'Top Hosts';

  @override
  String get topRooms => 'Top Rooms';

  @override
  String get daily => 'Today';

  @override
  String get weekly => 'This week';

  @override
  String get noRankings => 'No one is ranked yet.';

  @override
  String get joining => 'Joining the mehfil…';

  @override
  String joined(String name) {
    return '$name joined';
  }

  @override
  String get roomEnded => 'You are no longer in this room.';

  @override
  String get youLeft => 'You left the room.';

  @override
  String get leave => 'Leave';

  @override
  String get leaveRoomTitle => 'Leave this room?';

  @override
  String get sayHi => 'Say salam…';

  @override
  String get mute => 'Mute';

  @override
  String get unmute => 'Unmute';

  @override
  String get allowMic => 'Allow mic';

  @override
  String get takeSeat => 'Take the mic';

  @override
  String get leaveSeat => 'Leave seat';

  @override
  String get lockSeat => 'Lock seat';

  @override
  String get unlockSeat => 'Unlock seat';

  @override
  String get removeFromSeat => 'Remove from seat';

  @override
  String get inviteToMic => 'Invite to mic';

  @override
  String get inviteSent => 'Invitation sent';

  @override
  String get micInviteTitle => 'The host invites you to the mic';

  @override
  String get micNeeded => 'Allow the microphone in your phone settings to record.';

  @override
  String get makeCohost => 'Make co-host';

  @override
  String get removeCohost => 'Remove co-host';

  @override
  String get kick => 'Remove for 10 min';

  @override
  String get ban => 'Ban';

  @override
  String get unban => 'Remove ban';

  @override
  String banTitle(String name) {
    return 'Ban $name?';
  }

  @override
  String get host => 'Host';

  @override
  String get seller => 'Seller';

  @override
  String get noOne => 'No one here yet.';

  @override
  String get roomSettings => 'Room settings';

  @override
  String roomLevel(int n) {
    return 'Room level $n';
  }

  @override
  String seatsUnlocked(int n) {
    return 'up to $n seats';
  }

  @override
  String get announcement => 'Announcement';

  @override
  String get closeRoom => 'Close room';

  @override
  String get closeRoomTitle => 'Close this room for everyone?';

  @override
  String get karaokeMusic => 'Karaoke and music';

  @override
  String get songs => 'Songs';

  @override
  String get sing => 'Sing this';

  @override
  String get singQueue => 'Singers';

  @override
  String get nextSinger => 'Next singer';

  @override
  String get queueEmpty => 'No one is waiting to sing.';

  @override
  String get playMusic => 'Play in room';

  @override
  String get noTracks => 'No licensed songs have been added yet.';

  @override
  String get voiceConnecting => 'Connecting voice…';

  @override
  String get voiceReconnecting => 'Weak connection. Reconnecting voice…';

  @override
  String get voiceFailed => 'Voice is not connected. Tap to try again.';

  @override
  String get gift => 'Gift';

  @override
  String get gifts => 'Gifts';

  @override
  String get noGifts => 'No gifts available.';

  @override
  String giftSent(String name, String gift, int count, String to) {
    return '$name sent $gift ×$count to $to';
  }

  @override
  String get balance => 'Balance';

  @override
  String get report => 'Report';

  @override
  String get reportRoom => 'Report room';

  @override
  String get reportWhy => 'What is wrong?';

  @override
  String get reportThanks => 'Thank you. Our team will review it.';

  @override
  String get repSpam => 'Spam';

  @override
  String get repAbuse => 'Abuse or harassment';

  @override
  String get repSexual => 'Sexual content';

  @override
  String get repFraud => 'Fraud or scam';

  @override
  String get repMinor => 'A child may be at risk';

  @override
  String get repOther => 'Something else';

  @override
  String get photo => 'Photo';

  @override
  String get voiceMessage => 'Voice message';

  @override
  String get friends => 'Friends';

  @override
  String get noMessages => 'No messages yet. Meet someone in a room.';

  @override
  String get startChat => 'Say salam to start.';

  @override
  String get typeMessage => 'Message';

  @override
  String recording(int n) {
    return 'Recording… ${n}s';
  }

  @override
  String get youBlocked => 'You blocked this person.';

  @override
  String get requests => 'Requests';

  @override
  String get following => 'Following';

  @override
  String get followers => 'Followers';

  @override
  String get follow => 'Follow';

  @override
  String get noFriends => 'No friends yet.';

  @override
  String get noRequests => 'No requests.';

  @override
  String get noFollowing => 'You are not following anyone yet.';

  @override
  String get findUser => 'Find by ID';

  @override
  String get enterUserId => 'Enter user ID';

  @override
  String get notifications => 'Notifications';

  @override
  String get noNotifications => 'Nothing new.';

  @override
  String nFollow(String name) {
    return '$name started following you';
  }

  @override
  String nFriend(String name) {
    return '$name sent a friend request';
  }

  @override
  String nFriendOk(String name) {
    return '$name is now your friend';
  }

  @override
  String nRoom(String name, String room) {
    return '$name invited you to $room';
  }

  @override
  String nTrade(String name) {
    return '$name sent a coin request';
  }

  @override
  String get nWithdraw => 'Withdrawal request updated';

  @override
  String nFamily(String name) {
    return '$name wants to join your family';
  }

  @override
  String get nFamilyOk => 'You are now in the family';

  @override
  String get nApproved => 'Your application was approved';

  @override
  String get nReviewed => 'Your application was reviewed';

  @override
  String get post => 'Post';

  @override
  String get shareMoment => 'Share a moment…';

  @override
  String get deleteMoment => 'Delete this moment?';

  @override
  String get noMoments => 'No moments yet.';

  @override
  String get noComments => 'No comments yet.';

  @override
  String get addComment => 'Add a comment';

  @override
  String get wallet => 'Wallet';

  @override
  String get coins => 'Coins';

  @override
  String get diamonds => 'Diamonds';

  @override
  String get points => 'Points';

  @override
  String get onHold => 'On hold';

  @override
  String get exchange => 'Exchange';

  @override
  String get exchangeTitle => 'Exchange for coins';

  @override
  String get exchangeOneWay => 'Coins cannot be changed back.';

  @override
  String get buyCoins => 'Buy coins';

  @override
  String get testMode => 'TEST MODE';

  @override
  String get purchasesClosed => 'Coin purchases are not open yet.';

  @override
  String get checkoutPending => 'Online checkout is waiting for merchant approval.';

  @override
  String get testPayTitle => 'Test payment';

  @override
  String get testPayBody => 'No real money is charged. Add test coins?';

  @override
  String get noTransactions => 'No transactions yet.';

  @override
  String get txGiftSent => 'Gift sent';

  @override
  String get txGiftReceived => 'Gift received';

  @override
  String get txPurchase => 'Coin purchase';

  @override
  String get txTask => 'Task reward';

  @override
  String get txCommission => 'Agency commission';

  @override
  String get txFamily => 'Family reward';

  @override
  String get txAdjust => 'Support adjustment';

  @override
  String get txTrade => 'Coin trade';

  @override
  String get sellers => 'Coin sellers';

  @override
  String get noSellers => 'No verified sellers yet.';

  @override
  String get becomeSeller => 'Become a verified coin seller';

  @override
  String get sellerOnline => 'Show me as online';

  @override
  String get apply => 'Apply';

  @override
  String get applicationPending => 'Your application is being reviewed.';

  @override
  String get applicationSent => 'Application sent';

  @override
  String get whatsappNumber => 'WhatsApp number';

  @override
  String get city => 'City';

  @override
  String get tradingClosed => 'Coin trading is not open yet.';

  @override
  String get buy => 'Buy';

  @override
  String get sell => 'Sell';

  @override
  String get buySafety => 'Pay only after the seller accepts and the coins are held. Never share a PIN or OTP.';

  @override
  String get sellSafety => 'Release coins only after the money is in your account.';

  @override
  String get sendRequest => 'Send request';

  @override
  String get requestSent => 'Request sent';

  @override
  String get myTrades => 'My trades';

  @override
  String get trades => 'Trades';

  @override
  String get noTrades => 'No trades yet.';

  @override
  String get paymentReceived => 'I received payment';

  @override
  String get releaseTitle => 'Release the coins?';

  @override
  String get releaseBody => 'Check your account first. This cannot be undone.';

  @override
  String get releaseCoins => 'Release coins';

  @override
  String get stPending => 'Pending';

  @override
  String get stSeller => 'Waiting for seller';

  @override
  String get stAdmin => 'Waiting for review';

  @override
  String get stAccepted => 'Accepted';

  @override
  String get stApproved => 'Approved';

  @override
  String get stCompleted => 'Completed';

  @override
  String get stRejected => 'Rejected';

  @override
  String get stCancelled => 'Cancelled';

  @override
  String get withdraw => 'Withdraw';

  @override
  String get newRequest => 'New';

  @override
  String get assigned => 'Assigned to me';

  @override
  String get withdrawalsClosed => 'Withdrawals are not open yet. Your diamonds stay safe in your wallet.';

  @override
  String minimum(String n) {
    return 'Minimum $n';
  }

  @override
  String get payTo => 'Pay to';

  @override
  String get accountName => 'Account name';

  @override
  String get accountNumber => 'Mobile account number';

  @override
  String get payThroughSeller => 'Paid by';

  @override
  String get mehfilTeam => 'Mehfil team';

  @override
  String get requestWithdrawal => 'Request withdrawal';

  @override
  String get paymentReference => 'Payment reference';

  @override
  String get markPaid => 'Mark as paid';

  @override
  String get families => 'Families';

  @override
  String get myFamily => 'My family';

  @override
  String get createFamily => 'Create family';

  @override
  String get noFamilies => 'No families yet.';

  @override
  String get familyName => 'Family name';

  @override
  String get familyTag => 'Tag, 2 to 5 letters';

  @override
  String get motto => 'Motto';

  @override
  String memberCount(int n) {
    return '$n members';
  }

  @override
  String get members => 'Members';

  @override
  String get contribution => 'Contribution';

  @override
  String get owner => 'Leader';

  @override
  String get elder => 'Admin';

  @override
  String get makeElder => 'Make admin';

  @override
  String get removeElder => 'Remove admin';

  @override
  String get chat => 'Chat';

  @override
  String get events => 'Events';

  @override
  String get eventTitle => 'Event name';

  @override
  String get addEvent => 'Add event';

  @override
  String get noEvents => 'No events planned.';

  @override
  String get weeklyGoal => 'Weekly goal';

  @override
  String get claimReward => 'Claim weekly reward';

  @override
  String get joinFamily => 'Ask to join';

  @override
  String get leaveFamilyTitle => 'Leave this family?';

  @override
  String get hostCenter => 'Host and agency';

  @override
  String get hosts => 'Hosts';

  @override
  String get agency => 'Agency';

  @override
  String get hostIntro => 'Verified hosts get daily tasks, monthly targets and salary. Tell us what you do on the mic.';

  @override
  String get talent => 'Your talent';

  @override
  String get agencyCodeOptional => 'Agency code (optional)';

  @override
  String get adultConfirm => 'I am 18 or older.';

  @override
  String get micTime => 'Mic time';

  @override
  String get giftEarnings => 'Gift earnings';

  @override
  String get monthlyTargets => 'Monthly targets';

  @override
  String targetLine(int h, String d) {
    return '$h hours and $d diamonds';
  }

  @override
  String get salary => 'Salary';

  @override
  String get salaryRecords => 'Salary records';

  @override
  String get noRecords => 'No records yet.';

  @override
  String get agencyIntro => 'Agencies recruit hosts and earn commission on their gifts. An admin reviews every agency.';

  @override
  String get agencyName => 'Agency name';

  @override
  String get cnicLast4 => 'Last 4 digits of CNIC';

  @override
  String get registerAgency => 'Register agency';

  @override
  String get agencyCode => 'Agency code';

  @override
  String hostCount(int n) {
    String _temp0 = intl.Intl.pluralLogic(n, locale: localeName, other: '$n hosts', one: '1 host');
    return '$_temp0';
  }

  @override
  String get commission => 'Commission';

  @override
  String get noHosts => 'No hosts yet. Share your agency code.';

  @override
  String get removeHostTitle => 'Remove this host from your agency?';

  @override
  String get rewards => 'Rewards';

  @override
  String get luckyWheel => 'Lucky wheel';

  @override
  String get freeSpin => 'One free spin every day';

  @override
  String get spin => 'Spin';

  @override
  String get comeTomorrow => 'Come back tomorrow';

  @override
  String wonPoints(int n) {
    return 'You won $n points!';
  }

  @override
  String get noLuck => 'No prize this time.';

  @override
  String get dailyTasks => 'Daily tasks';

  @override
  String get claim => 'Claim';

  @override
  String plusPoints(int n) {
    return '+$n points';
  }

  @override
  String get taskCheckin => 'Check in today';

  @override
  String taskJoin(int n) {
    return 'Join $n rooms';
  }

  @override
  String taskMic(int n) {
    return 'Spend $n minutes on the mic';
  }

  @override
  String taskGift(int n) {
    return 'Send $n gift';
  }

  @override
  String taskReceive(int n) {
    return 'Receive $n gifts';
  }

  @override
  String get games => 'Games';

  @override
  String get ludo => 'Ludo';

  @override
  String get rangCards => 'Rang Cards';

  @override
  String get domino => 'Domino';

  @override
  String get truthDare => 'Truth & Dare';

  @override
  String get gamesOpenHint => 'Create a table or join one below. All games are free.';

  @override
  String get gamesRoomHint => 'Only people in this room can join these tables.';

  @override
  String get openTables => 'Open tables';

  @override
  String get noTables => 'No open tables.';

  @override
  String waitingPlayers(int n, int max) {
    return '$n of $max players are here';
  }

  @override
  String get startGame => 'Start game';

  @override
  String get gameOver => 'This game has ended.';

  @override
  String get gameDraw => 'No winner this time';

  @override
  String winner(String name) {
    return '$name wins!';
  }

  @override
  String get leaveGameTitle => 'Leave now? The game will end.';

  @override
  String get yourTurn => 'Your turn';

  @override
  String turnOf(String name) {
    return '$name’s turn';
  }

  @override
  String get skipPlayer => 'Skip player';

  @override
  String get roll => 'Roll';

  @override
  String get pickToken => 'Choose a token';

  @override
  String get stock => 'Tiles left';

  @override
  String get drawTile => 'Draw a tile';

  @override
  String get drawCard => 'Draw a card';

  @override
  String get pass => 'Pass';

  @override
  String get whichEnd => 'Which end?';

  @override
  String get firstEnd => 'Left';

  @override
  String get lastEnd => 'Right';

  @override
  String get chooseColor => 'Choose a colour';

  @override
  String get chooseTruthDare => 'Truth or dare?';

  @override
  String get truth => 'Truth';

  @override
  String get dare => 'Dare';

  @override
  String get profile => 'Profile';

  @override
  String get editProfile => 'Edit profile';

  @override
  String get displayName => 'Display name';

  @override
  String get username => 'Username';

  @override
  String get bio => 'Bio';

  @override
  String get gender => 'Gender';

  @override
  String get male => 'Male';

  @override
  String get female => 'Female';

  @override
  String get other => 'Other';

  @override
  String get notSay => 'Prefer not to say';

  @override
  String get country => 'Country';

  @override
  String get copied => 'ID copied';

  @override
  String get addFriend => 'Add friend';

  @override
  String get message => 'Message';

  @override
  String get block => 'Block';

  @override
  String get unblock => 'Unblock';

  @override
  String blockTitle(String name) {
    return 'Block $name?';
  }

  @override
  String get blockBody => 'They cannot message, follow or add you, and you will not see their messages.';

  @override
  String get settings => 'Settings';

  @override
  String get language => 'Language';

  @override
  String get blockedUsers => 'Blocked people';

  @override
  String get noBlocked => 'You have not blocked anyone.';

  @override
  String get privacyPolicy => 'Privacy';

  @override
  String get privacySummary =>
      'We store your profile, rooms, messages, moments and coin history to run the app. Voice in rooms is live and is not recorded by us. Only you, the other person and the server can access private messages. Withdrawal details are seen only by you, the assigned seller and admins. Deleting your account removes your profile, posts, chats and photos; money records are kept without your name.';

  @override
  String get communityRules => 'Community rules';

  @override
  String get rulesText =>
      'Respect everyone. No harassment, hate, sexual content, threats, fraud or gambling. Never share OTPs or PINs. Play only music you have the right to use. You must be 18 or older. Report anything unsafe.';

  @override
  String get readFull => 'Read the full version';

  @override
  String get licenses => 'Open source licences';

  @override
  String get deleteAccount => 'Delete account';

  @override
  String get deleteBody => 'Your profile, posts, chats, coins and diamonds will be removed permanently.';

  @override
  String get typeDelete => 'Type DELETE to confirm';

  @override
  String get admin => 'Admin dashboard';

  @override
  String get users => 'Users';

  @override
  String get reports => 'Reports';

  @override
  String get rooms => 'Rooms';

  @override
  String get auditLog => 'Audit log';

  @override
  String get searchUserHint => 'User ID or username';

  @override
  String get adjustWallet => 'Adjust wallet';

  @override
  String get amountSigned => 'Amount (use minus to deduct)';

  @override
  String setRole(String role) {
    return 'Set role: $role';
  }

  @override
  String get noReports => 'No open reports.';

  @override
  String get hidePost => 'Hide post';

  @override
  String get actionTaken => 'Action taken';

  @override
  String get prepareSalaries => 'Prepare salaries';

  @override
  String get monthFormat => 'Month (YYYY-MM)';

  @override
  String get loadDefaults => 'Load default gifts';

  @override
  String get addTrack => 'Add licensed track';

  @override
  String get trackTitle => 'Song title';

  @override
  String get artist => 'Artist';

  @override
  String get audioUrl => 'Audio URL (https)';

  @override
  String get licenceProof => 'Licence and proof';

  @override
  String get paymentMode => 'Payment mode';

  @override
  String get legalApproved => 'Legal and merchant approval recorded';

  @override
  String get coinTrading => 'Coin seller trading';

  @override
  String get rates => 'Rates and limits';

  @override
  String get riskTitle => 'Turn on real-money feature?';

  @override
  String get riskBody => 'Do this only after legal review, merchant approval and enough cash to pay withdrawals.';

  @override
  String get economyNote =>
      '2,000,000 coins = 1 USD = 280 PKR is a proposal, not a promise. Host share, agency commission, payment fees and exchange rate changes all come out of the same dollar.';

  @override
  String get errorOffline => 'Could not reach the server. Check your internet connection.';

  @override
  String get errorCode => 'The code is wrong or has expired.';

  @override
  String get errorUsername => 'That username is taken.';

  @override
  String get errorWithdrawalOpen => 'Finish or cancel your withdrawal first.';

  @override
  String get connecting => 'Connecting to the server. The first time can take a minute.';

  @override
  String get noSignIn => 'Sign-in is not set up on this server yet.';

  @override
  String get purchasedCoins => 'Coins';

  @override
  String get eligibleEarnings => 'Diamonds';

  @override
  String get pendingEarnings => 'Pending diamonds';

  @override
  String get reservedWithdrawal => 'Reserved for withdrawal';

  @override
  String get coinsNote => 'For gifts and purchases in the app. They cannot be withdrawn.';

  @override
  String get earningsNote => 'Earned from gifts and approved activity. Only diamonds can be withdrawn.';

  @override
  String get loadMore => 'Show more';

  @override
  String welcomeName(String value) {
    return 'Salam, $value';
  }

  @override
  String get txRefund => 'Refund';

  @override
  String get txRelease => 'Earnings released';

  @override
  String get txHostReward => 'Host reward';

  @override
  String get txSellerStock => 'Seller stock';

  @override
  String get txMembership => 'VIP or SVIP membership';

  @override
  String get txItem => 'Item purchase';

  @override
  String get txGame => 'Game reward';

  @override
  String get txEvent => 'Event reward';

  @override
  String get txPromo => 'Promotion';

  @override
  String get myRooms => 'My rooms';

  @override
  String get roomIdle => 'Closed now';

  @override
  String get micPermission => 'Who may take the mic';

  @override
  String get micOpen => 'Anyone';

  @override
  String get micByRequest => 'Ask first';

  @override
  String get micByInvite => 'Moderators choose';

  @override
  String get askMic => 'Ask for the mic';

  @override
  String get cancelMicRequest => 'Cancel my mic request';

  @override
  String get micAsked => 'Request sent. A moderator will answer.';

  @override
  String get micChosen => 'In this room moderators choose who speaks.';

  @override
  String get micRequests => 'Mic requests';

  @override
  String get moderator => 'Moderator';

  @override
  String get makeModerator => 'Make moderator';

  @override
  String get removeModerator => 'Remove as moderator';

  @override
  String get stopChat => 'Stop messages';

  @override
  String get allowChat => 'Allow messages';

  @override
  String get invitePerson => 'Invite by user ID';

  @override
  String get keptOut => 'Removed people';

  @override
  String get liveReconnecting => 'Connection lost. Reconnecting…';

  @override
  String get voiceOff => 'Voice is not set up on this server yet. Chat and mic seats work.';

  @override
  String get voiceNoMic => 'Allow the microphone in your phone settings to speak.';

  @override
  String get leftKicked => 'A moderator removed you from this room.';

  @override
  String get leftClosed => 'The owner closed this room.';

  @override
  String get leftLocked => 'Mehfil Live locked this room.';

  @override
  String get leftElsewhere => 'You entered another room on another phone.';

  @override
  String get leftBlocked => 'Your account may not use rooms right now.';

  @override
  String get errorRoomPassword => 'Wrong room password.';

  @override
  String get errorRoomInvite => 'This room is only for invited people.';

  @override
  String get errorRoomNotOpen => 'The owner has not opened this room yet.';

  @override
  String get errorRoomFull => 'This room is full.';

  @override
  String get errorRoomExists => 'You already have a room.';

  @override
  String get errorSeatTaken => 'Somebody is already using this mic.';

  @override
  String get errorNoSeat => 'All mics are in use.';

  @override
  String get errorSeatLocked => 'This mic is locked.';

  @override
  String get errorSeatReserved => 'This mic is for the room owner.';

  @override
  String get errorSeatsBusy => 'Clear the last mics first.';

  @override
  String get errorMutedByModerator => 'A moderator muted your mic.';

  @override
  String get errorChatMuted => 'A moderator stopped your messages in this room.';

  @override
  String get errorWords => 'Please choose different words.';

  @override
  String get support => 'Help and support';

  @override
  String get askHelp => 'Ask for help';

  @override
  String get noTickets => 'You have not asked for help yet.';

  @override
  String get ticketSubject => 'Subject';

  @override
  String get ticketAbout => 'What is it about?';

  @override
  String get ticketMessage => 'Describe the problem';

  @override
  String get ticketReference => 'Payment reference (optional)';

  @override
  String get ticketWarning => 'Never send a password or sign-in code. Our team will not ask for them.';

  @override
  String get catGeneral => 'General';

  @override
  String get catAccount => 'Account';

  @override
  String get catRecharge => 'Buying coins';

  @override
  String get catWithdrawal => 'Withdrawal';

  @override
  String get catGifts => 'Gifts';

  @override
  String get catRooms => 'Rooms';

  @override
  String get catSeller => 'Coin seller';

  @override
  String get catHostAgency => 'Host or agency';

  @override
  String get catTechnical => 'App problem';

  @override
  String get addPicture => 'Add picture';

  @override
  String get removePicture => 'Remove picture';

  @override
  String get picture => 'Picture';

  @override
  String get ticketSent => 'Sent. We will answer here.';

  @override
  String get stOpen => 'Sent';

  @override
  String get stWorking => 'In progress';

  @override
  String get stWaiting => 'Your answer is needed';

  @override
  String get stResolved => 'Solved';

  @override
  String get stClosed => 'Closed';

  @override
  String get stReceived => 'Received';

  @override
  String get stReview => 'Being reviewed';

  @override
  String get stReviewed => 'Reviewed';

  @override
  String get supportTeam => 'Mehfil Live support';

  @override
  String get problemSolved => 'My problem is solved';

  @override
  String get ticketReopens => 'Writing here opens the request again.';

  @override
  String get writeAnswer => 'Write a message';

  @override
  String get myReports => 'My reports';

  @override
  String get noReportsYet => 'You have not reported anything.';

  @override
  String get reportDetails => 'Tell us more (optional)';

  @override
  String get reportPrivate => 'The person will not be told who reported them.';

  @override
  String get kindPerson => 'A person';

  @override
  String get kindRoom => 'A room';

  @override
  String get kindMessage => 'A message';

  @override
  String get kindPayment => 'A payment';

  @override
  String get kindFamily => 'A family';

  @override
  String get errorReported => 'You already reported this. We are looking into it.';

  @override
  String get errorReportSelf => 'You cannot report yourself.';

  @override
  String get errorManyTickets => 'You have 5 open requests. Please write in one of them.';

  @override
  String get errorTicketClosed => 'This request is closed. Please open a new one.';

  @override
  String get errorPicture => 'This picture could not be used. Please choose another.';

  @override
  String get errorPictureLarge => 'This picture is too large.';

  @override
  String get errorCoins => 'Not enough balance.';

  @override
  String get errorPrice => 'The price has changed. Please check it again.';

  @override
  String get vipTitle => 'VIP and SVIP';

  @override
  String get store => 'Store';

  @override
  String get bag => 'My bag';

  @override
  String levelsClosed(String track) {
    return 'No $track level is on sale yet.';
  }

  @override
  String levelNone(String track) {
    return 'You have no $track level';
  }

  @override
  String levelUntil(String date) {
    return 'Until $date';
  }

  @override
  String forDays(int n) {
    return '$n days';
  }

  @override
  String get forever => 'Permanent';

  @override
  String get join => 'Join';

  @override
  String get renew => 'Renew';

  @override
  String levelCost(String coins, int n) {
    return '$coins coins are taken from your Purchased Coins for $n days.';
  }

  @override
  String itemCostForever(String coins) {
    return '$coins coins are taken from your Purchased Coins. The item is yours for good.';
  }

  @override
  String get levelHigher =>
      'The new level starts now at its full price. Time left on your present level keeps running beside it.';

  @override
  String get levelDone => 'Your membership is active. Its items are in your bag.';

  @override
  String get levelOwned => 'This level can be bought again after it ends.';

  @override
  String get levelLower => 'You already have a higher level.';

  @override
  String get levelLocked => 'You do not meet the conditions yet.';

  @override
  String needCoins(String coins, String spent) {
    return 'Spend $coins coins in the app. You have spent $spent.';
  }

  @override
  String needLevel(String level) {
    return 'Needs $level';
  }

  @override
  String get needGlory => 'Needs a complete Golden Glory collection';

  @override
  String get givesGoldName => 'Gold name in rooms';

  @override
  String get givesFirst => 'First among the guests in the room list';

  @override
  String get givesFullRooms => 'Enter rooms that are full';

  @override
  String givesModerators(int n) {
    return '$n more moderators in your own room';
  }

  @override
  String get frame => 'Frame';

  @override
  String get badge => 'Badge';

  @override
  String get entrance => 'Entrance';

  @override
  String get frames => 'Avatar frames';

  @override
  String get badges => 'Badges';

  @override
  String get entrances => 'Entry effects';

  @override
  String get storeEmpty => 'Nothing is for sale here yet.';

  @override
  String get itemDone => 'It is in your bag.';

  @override
  String get inBag => 'In your bag';

  @override
  String get bagEmpty => 'Your bag is empty.';

  @override
  String get wear => 'Wear';

  @override
  String get takeOff => 'Take off';

  @override
  String get expiredItems => 'Ended';

  @override
  String itemEnded(String date) {
    return 'Ended $date';
  }

  @override
  String get itemBought => 'Bought';

  @override
  String get itemPrize => 'Prize';

  @override
  String get bubbles => 'Chat bubbles';

  @override
  String get profileBanners => 'Banners';

  @override
  String get nameTags => 'Name tags';

  @override
  String get micWaves => 'Mic waves';

  @override
  String get roomBackgrounds => 'Room backgrounds';

  @override
  String get bubble => 'Bubble';

  @override
  String get storeNote => 'Decorations only. Gifts are in the gift drawer of a room.';

  @override
  String get from => 'From';

  @override
  String get tryOnText => 'Salam everyone!';

  @override
  String get givesInvisible => 'Come into rooms without being announced';

  @override
  String get givesNoKick => 'Nobody can kick you from a room';

  @override
  String get givesBanner => 'Your arrival is shown in every room';

  @override
  String get hiddenEntry => 'Invisible entry';

  @override
  String get hiddenEntryNote =>
      'You come in without a message or animation. The host and moderators still see you in the list, and everybody does while you are on a mic.';

  @override
  String get hiddenNow => 'Invisible';

  @override
  String entryBanner(String name, String room) {
    return '$name has come into $room';
  }

  @override
  String get levelColorName => 'Name in the colour of this level';

  @override
  String get errorOwned => 'You already own this.';

  @override
  String get errorItemExpired => 'This item has ended.';

  @override
  String get errorNotInRoom => 'Both people must be in the room.';

  @override
  String get giftsClosed => 'Gifts are closed at the moment.';

  @override
  String get giftDone => 'Gift sent';

  @override
  String get giftNobody => 'Nobody else is on a microphone. Tap a person in the people list to send a gift.';

  @override
  String get sendGift => 'Send a gift';

  @override
  String get goldenGlory => 'Golden Glory';

  @override
  String get gloryComplete => 'Golden Glory complete';

  @override
  String get bankTransfer => 'Bank transfer';

  @override
  String get copy => 'Copy';

  @override
  String get copiedText => 'Copied';

  @override
  String get bonus => 'bonus';

  @override
  String get order => 'Order';

  @override
  String get myOrders => 'My orders';

  @override
  String get makeOrder => 'Make order';

  @override
  String get orderHow =>
      'The price is held for 72 hours. You send the money, then type its transaction number here. Coins are added after our team has checked the payment.';

  @override
  String get rechargeClosed => 'Buying coins is not open yet.';

  @override
  String get stToPay => 'Waiting for your payment';

  @override
  String get stCoinsAdded => 'Coins added';

  @override
  String get stRefunded => 'Refunded';

  @override
  String get stExpired => 'Expired';

  @override
  String get stSending => 'Being sent';

  @override
  String get payBefore => 'Pay before';

  @override
  String get payWith => 'Paid with';

  @override
  String get payStep => '1. Send the money';

  @override
  String get paidStep => '2. Tell us about it';

  @override
  String get payAsk => 'Payment details are missing. Please ask support before you send money.';

  @override
  String get transactionNumber => 'Transaction number';

  @override
  String get addReceipt => 'Add receipt picture';

  @override
  String get paySafety => 'Send the exact amount. Never share a PIN or sign-in code with anyone.';

  @override
  String get iHavePaid => 'I have paid';

  @override
  String get paymentSent => 'Sent. We will check your payment.';

  @override
  String get referenceShort => 'Type the transaction number from your receipt.';

  @override
  String get reviewNote => 'Our team is checking your payment. We will tell you when the coins arrive.';

  @override
  String get orderExpired =>
      'This order has expired. Please make a new one. If you already paid, ask support for help.';

  @override
  String get payoutsClosed => 'Withdrawals are not open yet. Your diamonds stay safe in your wallet.';

  @override
  String get amountUsd => 'Amount in US dollars';

  @override
  String get amountWrong => 'Type an amount such as 10 or 12.50.';

  @override
  String get mobileWrong => 'Type the account number like 03001234567.';

  @override
  String get ibanWrong => 'Type the full IBAN. It starts with PK and has 24 characters.';

  @override
  String get nameWrong => 'Type the name on the account.';

  @override
  String get chooseSeller => 'Choose a seller.';

  @override
  String get sellerPayoutNote => 'The seller sends you the money. Then you confirm here that it arrived.';

  @override
  String get contact => 'Contact';

  @override
  String get sentAmount => 'Amount sent';

  @override
  String get confirmReceiptNote => 'Confirm only after you see the money in your account. This cannot be undone.';

  @override
  String get moneyArrived => 'I received the money';

  @override
  String get cancelPayout => 'Cancel withdrawal';

  @override
  String get complain => 'Complain';

  @override
  String get sellerSafety =>
      'Contact a seller and give them your ID. Pay only sellers on this list, and never share a PIN or sign-in code.';

  @override
  String get sellerPurchases => 'Bought from sellers';

  @override
  String get myComplaints => 'My complaints';

  @override
  String get errorReferenceUsed => 'This transaction number was already used.';

  @override
  String get errorManyOrders => 'You have five open orders. Finish those first.';

  @override
  String get errorPictureUsed => 'This picture is already attached to another payment.';

  @override
  String get errorComplaintOpen => 'A complaint about this is already open.';

  @override
  String get errorTooLate => 'This can no longer be changed.';

  @override
  String officialTime(int n) {
    return 'Usually within $n hours';
  }

  @override
  String get errorYourself => 'You cannot do this with your own account.';

  @override
  String get errorContact => 'You cannot contact this person.';

  @override
  String get chatWait => 'Please wait until this person answers.';

  @override
  String get errorPicturesLater => 'You can send pictures after this person answers or becomes your friend.';

  @override
  String get errorMessaging => 'Your account may not send messages right now.';

  @override
  String get errorFamilyName => 'Another family already has this name.';

  @override
  String get errorInFamily => 'You are already in a family.';

  @override
  String get errorFamilyFull => 'This family is full.';

  @override
  String get errorFamilyInvite => 'Only invited people can join this family.';

  @override
  String get errorFamilyRefused => 'You cannot join this family.';

  @override
  String get familySuspended => 'Mehfil Live has suspended this family. Chat and changes are closed.';

  @override
  String get errorRequestGone => 'This request is no longer open.';

  @override
  String get errorHandOver => 'Make somebody else the leader first, or close the family.';

  @override
  String get errorNotInFamily => 'You are not in this family.';

  @override
  String get errorEldersOnly => 'Only the leader and admins can do this.';

  @override
  String get errorOwnerOnly => 'Only the family leader can do this.';

  @override
  String get errorNotOnPerson => 'You cannot do this to this person.';

  @override
  String get seen => 'Read';

  @override
  String chatLeft(int n) {
    return 'Until this person answers you can send $n more messages, without pictures.';
  }

  @override
  String get chatGone => 'This account was deleted.';

  @override
  String get sendPicture => 'Send a picture';

  @override
  String get deleteForAll => 'Delete for everyone';

  @override
  String get noPerson => 'Nobody has this ID or username.';

  @override
  String get unfriend => 'Remove friend';

  @override
  String unfriendTitle(String name) {
    return 'Remove $name from your friends?';
  }

  @override
  String get friendsNow => 'You are friends';

  @override
  String wantsFriend(String name) {
    return '$name wants to be your friend';
  }

  @override
  String get cancelRequest => 'Cancel request';

  @override
  String get sentRequests => 'Requests I sent';

  @override
  String get noFollowers => 'Nobody follows you yet.';

  @override
  String get familyChat => 'Family chat';

  @override
  String get searchFamilies => 'Family name, tag or ID';

  @override
  String get familyTagHint => 'Tag, 2 to 5 English letters or digits';

  @override
  String get familyNameShort => 'Use at least 3 letters.';

  @override
  String get familyNotice => 'Notice for the family';

  @override
  String get joinOpen => 'Anyone may join';

  @override
  String get joinRequest => 'After approval';

  @override
  String get joinNow => 'Join this family';

  @override
  String familyInvited(String name) {
    return '$name invited you';
  }

  @override
  String get familyAsked => 'You asked to join. Waiting for an answer.';

  @override
  String get invitedWaiting => 'Invited, no answer yet';

  @override
  String get member => 'Member';

  @override
  String membersOf(int n, int max) {
    return '$n of $max members';
  }

  @override
  String get editFamily => 'Edit family';

  @override
  String get leaveFamily => 'Leave family';

  @override
  String get closeFamily => 'Close family';

  @override
  String get closeFamilyTitle => 'Close this family for good?';

  @override
  String get closeFamilyBody => 'Every member leaves and the family chat ends. This cannot be undone.';

  @override
  String get makeOwner => 'Make leader';

  @override
  String makeOwnerTitle(String name) {
    return 'Make $name the leader?';
  }

  @override
  String get makeOwnerBody => 'You become an admin. Only the new leader can give it back.';

  @override
  String get elderCan =>
      'Admins accept and invite people, remove members, delete messages, write the notice and look after the family room.';

  @override
  String removeMemberTitle(String name) {
    return 'Remove $name from the family?';
  }

  @override
  String get familyRanking => 'Family ranking';

  @override
  String get lastWeek => 'Last week';

  @override
  String get thisMonth => 'This month';

  @override
  String get noFamilyRanked => 'No family is ranked for this time yet.';

  @override
  String get rankNote =>
      'Ranked by the coins members spent on gifts while in the family. A new week starts on Monday, Pakistan time.';

  @override
  String myFamilyRank(int n) {
    return 'Your family is number $n';
  }

  @override
  String get myFamilyNoRank => 'Your family is not ranked for this time yet.';

  @override
  String rankThisWeek(int n) {
    return 'Number $n this week';
  }

  @override
  String get noRankYet => 'Not ranked this week yet';

  @override
  String get topReceivers => 'Top Charm';

  @override
  String get agencies => 'Agencies';

  @override
  String get noteGivers => 'Ranked by the coins spent on gifts. A new week starts on Monday, Pakistan time.';

  @override
  String get noteReceivers => 'Ranked by the coins of the gifts received. A new week starts on Monday, Pakistan time.';

  @override
  String get noteRooms =>
      'Ranked by the coins of the gifts sent in the room. A new week starts on Monday, Pakistan time.';

  @override
  String get noteHosts =>
      'Ranked by the coins of the gifts hosts received. A new week starts on Monday, Pakistan time.';

  @override
  String get noteFamilies =>
      'Ranked by the coins members spent on gifts while in the family. A new week starts on Monday, Pakistan time.';

  @override
  String get noteAgencies =>
      'Ranked by the coins of the gifts hosts received while in the agency. A new week starts on Monday, Pakistan time.';

  @override
  String placeMe(int n) {
    return 'You are number $n';
  }

  @override
  String placeRoom(int n) {
    return 'Your room is number $n';
  }

  @override
  String placeAgency(int n) {
    return 'Your agency is number $n';
  }

  @override
  String get placeNone => 'No place yet';

  @override
  String get noEventsNow => 'No events at the moment.';

  @override
  String get eventsNow => 'Now';

  @override
  String get eventsSoon => 'Coming soon';

  @override
  String get eventsPast => 'Finished';

  @override
  String get eventOne => 'Event';

  @override
  String eventStarts(String time) {
    return 'Starts $time';
  }

  @override
  String eventEnds(String time) {
    return 'Ends $time';
  }

  @override
  String eventEnded(String time) {
    return 'Ended $time';
  }

  @override
  String get eventCounting => 'Ended. The results are being counted.';

  @override
  String get eventRules => 'Rules';

  @override
  String get eventRewards => 'Rewards';

  @override
  String get eventPlaces => 'Places now';

  @override
  String get eventResults => 'Results';

  @override
  String get ruleGivers => 'Send gifts. Every coin you spend on them counts.';

  @override
  String get ruleReceivers => 'Receive gifts. Their coins count for you.';

  @override
  String get ruleRooms => 'Gifts sent inside a room count for that room.';

  @override
  String get ruleHosts => 'For approved hosts. The coins of the gifts they receive count.';

  @override
  String get ruleFamilies => 'Gifts sent by members count for their family.';

  @override
  String get ruleAgencies => 'Gifts received by an agency\'s hosts count for the agency.';

  @override
  String eventGifts(String names) {
    return 'Only these gifts count: $names';
  }

  @override
  String eventAccountAge(int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: 'The account must be at least $n days old at the start.',
      one: 'The account must be at least 1 day old at the start.',
    );
    return '$_temp0';
  }

  @override
  String eventLeast(String coins) {
    return 'A reward needs at least $coins coins of gifts.';
  }

  @override
  String get eventTie => 'With equal coins, whoever got there first is ahead.';

  @override
  String get eventOwner => 'The owner receives the reward.';

  @override
  String eventPlace(int n) {
    return 'Place $n';
  }

  @override
  String eventPlaceRange(int from, int to) {
    return 'Places $from to $to';
  }

  @override
  String get itemFrame => 'Frame';

  @override
  String get itemEntrance => 'Entrance';

  @override
  String get itemBadge => 'Badge';

  @override
  String get itemForever => 'Permanent';

  @override
  String itemDays(int n) {
    String _temp0 = intl.Intl.pluralLogic(n, locale: localeName, other: '$n days', one: '1 day');
    return '$_temp0';
  }

  @override
  String get trivia => 'Trivia';

  @override
  String get wordGame => 'Word game';

  @override
  String get miniGames => 'Mini games';

  @override
  String get modeClassic => 'Classic';

  @override
  String get modeQuick => 'Quick';

  @override
  String get modeMixed => 'Mixed';

  @override
  String get modeEasy => 'Easy';

  @override
  String get modeHard => 'Hard';

  @override
  String get howLudo =>
      'Bring your tokens home first. A six brings a token out, and landing on one token sends it back.';

  @override
  String get howLudoClassic => 'Four tokens each.';

  @override
  String get howLudoQuick => 'Two tokens each, and one is already on the way.';

  @override
  String get howTrivia => 'Choose the right answer. Whoever is faster gets more.';

  @override
  String get howWord => 'Put the letters in order. The hint tells you what the word means.';

  @override
  String get howCards => 'Lay a card with the same colour or sign. Whoever has no cards left wins.';

  @override
  String get howDomino => 'Lay a tile that fits one of the ends. Whoever has no tiles left wins.';

  @override
  String get howTruth => 'Answer a question or do a small task. Nobody wins, everybody laughs.';

  @override
  String get gamesFree => 'In games you win points for the ranking, not coins.';

  @override
  String get gamesClosed => 'The games are closed at the moment.';

  @override
  String playersRange(int min, int max) {
    return '$min to $max players';
  }

  @override
  String backToTable(String game) {
    return 'Back to your table: $game';
  }

  @override
  String get playNow => 'Play now';

  @override
  String get playNowHint => 'Finds other players and starts by itself.';

  @override
  String get openTable => 'Open a table';

  @override
  String pointsFor(String first, String second) {
    return '$first points for the first place, $second for the second.';
  }

  @override
  String get playerRanking => 'Player ranking';

  @override
  String get myGames => 'My games';

  @override
  String get noGamesYet => 'You have not played a game yet.';

  @override
  String scoreIs(int n) {
    return 'Score: $n';
  }

  @override
  String get voided => 'Voided';

  @override
  String get voidedNote => 'Our team voided this result. It does not count.';

  @override
  String get leaveTableTitle => 'Leave the game?';

  @override
  String get leaveTableBody => 'The others play on. You get no points for this game.';

  @override
  String get openProfile => 'Open profile';

  @override
  String get tableClosed => 'This table was closed.';

  @override
  String get notPlaying => 'You are no longer in this game.';

  @override
  String secondsShort(int n) {
    return '${n}s';
  }

  @override
  String get startsSoon => 'The game starts by itself soon.';

  @override
  String get hostStarts => 'The player who opened the table starts the game.';

  @override
  String get searching => 'Looking for another player…';

  @override
  String get practice => 'Alone it is only practice, without points.';

  @override
  String get inviteFriends => 'Invite friends';

  @override
  String get inviteOne => 'Invite';

  @override
  String get gameTie => 'It is a tie';

  @override
  String get youWin => 'You win!';

  @override
  String get leftGame => 'Left the game';

  @override
  String get pointsNote => 'Points count in the player ranking. They are not coins.';

  @override
  String get playAgain => 'Play again';

  @override
  String questionOf(int n, int total) {
    return 'Question $n of $total';
  }

  @override
  String answerRight(int n) {
    return 'Right! +$n';
  }

  @override
  String get answerWrong => 'Not this time';

  @override
  String get noAnswerGiven => 'Time is up';

  @override
  String get waitOthers => 'Waiting for the others…';

  @override
  String get takeBackLetter => 'Take the last letter back';

  @override
  String get wordHint => 'Tap the letters in order. Tap the word to take a letter back.';

  @override
  String wordWrong(int n) {
    return 'Not this word. Tries left: $n';
  }

  @override
  String gameOpened(String name, String game) {
    return '$name opened a table: $game';
  }

  @override
  String get blindBox => 'Lucky Blind Box';

  @override
  String get boxDaily => 'One free box every day.';

  @override
  String get boxOpen => 'Open the box';

  @override
  String get boxToday => 'Today you got';

  @override
  String get boxAlready => 'You already have this one, so nothing was added.';

  @override
  String get boxBag => 'See my bag';

  @override
  String boxNext(String time) {
    return 'Next box: $time';
  }

  @override
  String get boxChances => 'What can be inside, and how likely';

  @override
  String get boxFair => 'The box is free and cannot be bought. The server draws the result with exactly these chances.';

  @override
  String get boxClosed => 'The Lucky Blind Box is closed at the moment.';

  @override
  String get topPlayers => 'Game players';

  @override
  String get notePlayers => 'Ranked by the points from games. A new week starts on Monday, Pakistan time.';

  @override
  String get rulePlayers => 'Play games against others. The points for your place count.';

  @override
  String eventGames(String names) {
    return 'Only these games count: $names';
  }

  @override
  String eventLeastPoints(String points) {
    return 'A reward needs at least $points points.';
  }

  @override
  String get eventTiePoints => 'With equal points, whoever got there first is ahead.';

  @override
  String get repCheating => 'Cheating';

  @override
  String get errorGameClosed => 'This game is closed at the moment.';

  @override
  String get errorAtTable => 'You are already at a table. Leave it first.';

  @override
  String get errorGameStarted => 'This game has already started.';

  @override
  String get errorTableFull => 'This table is full.';

  @override
  String get errorFewPlayers => 'Another player is needed.';

  @override
  String get errorFewQuestions => 'There are not enough questions for this choice yet.';

  @override
  String get errorNotTableHost => 'Only the player who opened the table can start.';

  @override
  String get errorMove => 'That move is not possible now.';

  @override
  String get errorFriendsOnly => 'You can invite only your friends.';

  @override
  String get dawat => 'Greedy Dawat';

  @override
  String get dawatPro => 'Greedy Dawat Pro';

  @override
  String get dawatLine => 'Greedy Dawat Line';

  @override
  String get howTeenPatti =>
      'Three cards each. Play blind or look, stay in or pack. The best hand takes the pot of play points.';

  @override
  String get howDawat => 'Which dish will the wheel stop at?';

  @override
  String get howLine => 'Three of the same on a line win.';

  @override
  String get chanceGames => 'Games of chance';

  @override
  String get playPoints => 'Play points';

  @override
  String get playPointsNote => 'Play points are free. They cannot be bought, sent, exchanged for coins or withdrawn.';

  @override
  String takeDaily(String n) {
    return 'Take today’s $n';
  }

  @override
  String bringsPoints(String n) {
    return 'Everybody brings $n play points to the table.';
  }

  @override
  String get boxChances0 => 'Chances and pay';

  @override
  String get chanceFair =>
      'The server draws every result with exactly these chances, after everybody has chosen. Nobody can change it.';

  @override
  String get chooseNow => 'Choose now';

  @override
  String get resultNow => 'Result';

  @override
  String get tapToPut => 'Tap a place to put play points on it.';

  @override
  String youPut(String n) {
    return 'You put in $n';
  }

  @override
  String youWon(String n) {
    return 'You won $n play points!';
  }

  @override
  String get notThisTime => 'Not this time';

  @override
  String wonBy(String what) {
    return '$what wins';
  }

  @override
  String handLetter(String letter) {
    return 'Hand $letter';
  }

  @override
  String get handTrail => 'Trail';

  @override
  String get handPure => 'Pure sequence';

  @override
  String get handSequence => 'Sequence';

  @override
  String get handColor => 'Colour';

  @override
  String get handPair => 'Pair';

  @override
  String get handHigh => 'High card';

  @override
  String handOf(int n, int total) {
    return 'Hand $n of $total';
  }

  @override
  String get pot => 'Pot';

  @override
  String get packed => 'Packed';

  @override
  String get seenCards => 'Seen';

  @override
  String get blind => 'Blind';

  @override
  String get seeCards => 'See cards';

  @override
  String get pack => 'Pack';

  @override
  String get chaal => 'Chaal';

  @override
  String get raiseIt => 'Raise';

  @override
  String get showCards => 'Show';

  @override
  String get nextHandWait => 'You are out of this hand. The next one starts soon.';

  @override
  String wonHand(String name, String n) {
    return '$name won $n';
  }

  @override
  String endedWith(String n) {
    return '$n play points';
  }

  @override
  String linesOf(int n) {
    String _temp0 = intl.Intl.pluralLogic(n, locale: localeName, other: '$n lines', one: '1 line');
    return '$_temp0';
  }

  @override
  String get lineHow => 'Three of the same on a line win.';

  @override
  String spinFor(String n) {
    return 'Spin for $n';
  }

  @override
  String threeOf(String dish) {
    return 'Three $dish';
  }

  @override
  String get dishSamosa => 'Samosa';

  @override
  String get dishKarahi => 'Karahi';

  @override
  String get dishJalebi => 'Jalebi';

  @override
  String get dishKebab => 'Kebab';

  @override
  String get dishChai => 'Chai';

  @override
  String get dishBiryani => 'Biryani';

  @override
  String get dishGulab => 'Gulab jamun';

  @override
  String get dishMango => 'Mango';

  @override
  String get dishPakora => 'Pakora';

  @override
  String get dishBarfi => 'Barfi';

  @override
  String get dishNaan => 'Naan';

  @override
  String get dishKheer => 'Kheer';

  @override
  String get dishSajji => 'Sajji';

  @override
  String get dishSweet => 'Sweets';

  @override
  String get dishSavoury => 'Savoury';

  @override
  String get errorFewPoints => 'You do not have enough play points.';

  @override
  String get errorRoundOver => 'This round is over. Choose in the next one.';

  @override
  String get errorRoundLimit => 'That is more than one person can use in a round.';

  @override
  String get teenPatti => 'Teen Patti';

  @override
  String get diceGame => 'Dice';

  @override
  String get howWheel => 'Which colour will the wheel stop at?';

  @override
  String get howDice => 'Three dice: small, big, odd or even?';

  @override
  String get colorRed => 'Red';

  @override
  String get colorBlue => 'Blue';

  @override
  String get colorGreen => 'Green';

  @override
  String get colorGold => 'Gold';

  @override
  String get diceSmall => 'Small';

  @override
  String get diceBig => 'Big';

  @override
  String get diceOdd => 'Odd';

  @override
  String get diceEven => 'Even';

  @override
  String get diceTriple => 'Three alike';

  @override
  String get tripleNote =>
      '4 to 10 is small, 11 to 17 is big. When all three dice are the same, only “Three alike” wins.';

  @override
  String get sherBaaz => 'Sher ya Baaz';

  @override
  String get andarBahar => 'Andar Bahar';

  @override
  String get saatGame => 'Saat Upar Neeche';

  @override
  String get phalChakkar => 'Phal Chakkar';

  @override
  String get gaariRace => 'Gaari Race';

  @override
  String get ghoraRace => 'Ghora Race';

  @override
  String get sher => 'Sher';

  @override
  String get baaz => 'Baaz';

  @override
  String get barabar => 'Equal';

  @override
  String get andar => 'Andar';

  @override
  String get bahar => 'Bahar';

  @override
  String get under7 => 'Below 7';

  @override
  String get exactly7 => '7';

  @override
  String get over7 => 'Above 7';

  @override
  String carNo(int n) {
    return 'Car $n';
  }

  @override
  String horseNo(int n) {
    return 'Horse $n';
  }

  @override
  String get howSher => 'One card each. The higher one wins.';

  @override
  String get howAndar => 'On which side will the same card come?';

  @override
  String get howSaat => 'Two dice: below 7, above 7, or exactly 7?';

  @override
  String get howPhal => 'Which fruit will the wheel stop at?';

  @override
  String get howGaari => 'Six cars. Which one comes first?';

  @override
  String get howGhora => 'Eight horses. Which one comes first?';

  @override
  String get fruitBanana => 'Banana';

  @override
  String get fruitApple => 'Apple';

  @override
  String get fruitGrapes => 'Grapes';

  @override
  String get fruitOrange => 'Orange';

  @override
  String get fruitWatermelon => 'Watermelon';

  @override
  String get fruitGuava => 'Guava';

  @override
  String get fruitPomegranate => 'Pomegranate';

  @override
  String get carrom => 'Carrom';

  @override
  String get snakes => 'Saanp Seerhi';

  @override
  String get tictac => 'Tic Tac Toe';

  @override
  String get four => 'Chaar Ki Line';

  @override
  String get rps => 'Pathar Kaghaz Qainchi';

  @override
  String get memoryGame => 'Yaad ke Card';

  @override
  String get numbersGame => 'Number Pakro';

  @override
  String get tambola => 'Tambola';

  @override
  String get draughts => 'Draughts';

  @override
  String get shatranj => 'Shatranj';

  @override
  String get howCarrom => 'Drag on the board to aim. Pocket your own nine coins first.';

  @override
  String get howSnakes => 'Ladders take you up, snakes down. 100 wins.';

  @override
  String get howTictac => 'Three in a row. Two rounds win.';

  @override
  String get howFour => 'Four of your own in a line win.';

  @override
  String get howRps => 'Stone, paper or scissors. Three rounds win.';

  @override
  String get howMemory => 'Find the pairs. A pair gives another turn.';

  @override
  String get howNumbers => 'A number from 1 to 100 is hidden. Catch it.';

  @override
  String get howTambola => 'Everybody has a ticket. Call numbers in turn; the server marks them.';

  @override
  String get howDraughts => 'Jump over the other side. Taking is a must.';

  @override
  String get howShatranj => 'Chess with all the rules. A pawn at the end becomes a queen.';

  @override
  String ladderUp(String name, int n) {
    return '$name climbs up to $n';
  }

  @override
  String snakeDown(String name, int n) {
    return 'A snake takes $name down to $n';
  }

  @override
  String movedTo(String name, int n) {
    return '$name is on $n';
  }

  @override
  String get roundTie => 'This round is a tie';

  @override
  String roundWon(String name) {
    return '$name wins the round';
  }

  @override
  String roundNo(int n) {
    return 'Round $n';
  }

  @override
  String get stone => 'Stone';

  @override
  String get paper => 'Paper';

  @override
  String get scissors => 'Scissors';

  @override
  String otherChosen(String name) {
    return '$name has chosen';
  }

  @override
  String get hiddenBetween => 'The number is between these two.';

  @override
  String numberFound(String name, int n) {
    return '$name caught it: $n';
  }

  @override
  String numberHigher(int n) {
    return 'Higher than $n';
  }

  @override
  String numberLower(int n) {
    return 'Lower than $n';
  }

  @override
  String sayNumber(int n) {
    return 'Say $n';
  }

  @override
  String numbersCalled(int n) {
    return 'Numbers called: $n of 90';
  }

  @override
  String get callNumber => 'Call';

  @override
  String get prizeFive => 'First five numbers';

  @override
  String get prizeTop => 'Top line';

  @override
  String get prizeMiddle => 'Middle line';

  @override
  String get prizeBottom => 'Bottom line';

  @override
  String get prizeFull => 'Full house';

  @override
  String get check => 'Check! Save the king.';

  @override
  String get youAre => 'You';

  @override
  String get youAreWhite => 'Your coins are white';

  @override
  String get youAreBlack => 'Your coins are black';

  @override
  String get coinInWay => 'A coin is in the way. Move the striker.';

  @override
  String get shoot => 'Shoot';

  @override
  String get teenHaath => 'Teen Haath';

  @override
  String get howTeenHaath => 'Three hands. Choose the one that will win.';

  @override
  String get modeSimple => 'Simple';

  @override
  String get modePro => 'Pro';

  @override
  String get modePlus => 'Plus';

  @override
  String get pattiSimpleHow => 'Coffee table, small boot';

  @override
  String get pattiProHow => 'Table with chairs, medium boot';

  @override
  String get pattiPlusHow => 'Royal table with cakes, high boot';

  @override
  String bootIs(String n) {
    return 'Boot $n';
  }

  @override
  String fewPointsFor(String n) {
    return 'You need $n play points for this table. New free points come every day.';
  }

  @override
  String get blindBet => 'Blind';

  @override
  String get sideShow => 'Side show';

  @override
  String sideAsked(String name) {
    return '$name asks you for a side show';
  }

  @override
  String sideWaits(String a, String b) {
    return '$a asked $b for a side show';
  }

  @override
  String get sideYes => 'Accept';

  @override
  String get sideNo => 'Decline';

  @override
  String sideCards(String name) {
    return '$name’s cards in the side show';
  }

  @override
  String winsPot(String name) {
    return '$name wins!';
  }

  @override
  String get discover => 'Discover';

  @override
  String get profileTab => 'Profile';

  @override
  String get hot => 'Hot';

  @override
  String get newRooms => 'New';

  @override
  String get chatRooms => 'Chat';

  @override
  String get seeAll => 'See all';

  @override
  String get topThisWeek => 'Top gifters this week';

  @override
  String get bannerRooms => 'Your voice, your mehfil';

  @override
  String get bannerRoomsBody => 'Open your own room and invite friends';

  @override
  String get bannerVip => 'Be royal';

  @override
  String get bannerVipBody => 'Frames, emblems and grand entrances';

  @override
  String get bannerRank => 'Reach the top';

  @override
  String get bannerRankBody => 'New rankings every Monday';

  @override
  String get hostSeat => 'Host';

  @override
  String micsAndHost(String n) {
    return 'Host and $n';
  }

  @override
  String get emoji => 'Emoji';

  @override
  String entered(String name) {
    return '$name entered the room';
  }

  @override
  String get roomCover => 'Room cover';

  @override
  String get roomBackground => 'Room background';

  @override
  String get choosePhoto => 'Choose a photo';

  @override
  String get roomManage => 'Manage room';

  @override
  String get profileCover => 'Cover photo';

  @override
  String get giftWall => 'Gift wall';

  @override
  String get giftWallEmpty => 'No gifts yet';

  @override
  String get myRoom => 'My room';

  @override
  String get receivedHere => 'Received in this room';

  @override
  String get familyLogo => 'Family logo';

  @override
  String familyLevel(int n) {
    return 'Level $n';
  }

  @override
  String familyLevelNext(String points, String next) {
    return '$points of $next points';
  }

  @override
  String familyLevelTop(String points) {
    return '$points points, the highest level';
  }

  @override
  String get familyLevelNote =>
      'Finished tasks give the family points. A higher level brings a better badge and room for more members. Points are not coins.';

  @override
  String get familyRoom => 'Family room';

  @override
  String familyRoomOnline(int n) {
    return '$n in the room now';
  }

  @override
  String get familyRoomQuiet => 'Nobody is in the room. Any member can open it.';

  @override
  String get familyRoomNone => 'The leader has not made a family room yet.';

  @override
  String get familyRoomMake => 'Make the family room';

  @override
  String get familyRoomMakeBody => 'It comes on top of your own room. Admins of the family are its moderators.';

  @override
  String get familyRoomMembers => 'Members only';

  @override
  String get familyRoomAll => 'Everybody';

  @override
  String get familyTasks => 'Family tasks';

  @override
  String get familyCheckIn => 'Check in';

  @override
  String get familyCheckedIn => 'Checked in today';

  @override
  String collectPoints(int n) {
    return 'Collect $n';
  }

  @override
  String get collectedDone => 'Collected';

  @override
  String collectedToast(int n) {
    return '$n points for your family';
  }

  @override
  String familyLevelUp(int n) {
    return 'Your family is now level $n!';
  }

  @override
  String familyTaskCheckin(int n) {
    return '$n members check in';
  }

  @override
  String familyTaskCheckinWeek(int n) {
    return '$n check-ins together';
  }

  @override
  String familyTaskChat(int n) {
    return '$n members write in the family chat';
  }

  @override
  String familyTaskRoom(int n) {
    return '$n members visit the family room';
  }

  @override
  String familyTaskMic(int n) {
    return '$n minutes on the microphone';
  }

  @override
  String familyTaskGifts(int n) {
    return '$n gifts sent by members';
  }

  @override
  String get tasksEnd =>
      'A new day starts at midnight and a new week on Monday, Pakistan time. Collect points before then.';

  @override
  String get errorCheckedIn => 'You already checked in today.';

  @override
  String get errorTaskOpen => 'This task is not finished yet.';

  @override
  String get errorTaskCollected => 'Somebody already collected these points.';

  @override
  String get errorFamilyRoom => 'This family already has a room.';

  @override
  String get rank => 'Rank';

  @override
  String get total => 'Total';

  @override
  String get today => 'Today';

  @override
  String get thisWeek => 'This week';

  @override
  String get lastMonth => 'Last month';

  @override
  String get change => 'Change';

  @override
  String get stSuspended => 'Suspended';

  @override
  String get stHeld => 'On hold';

  @override
  String get stPaid => 'Paid';

  @override
  String get hostSuspended => 'Your host account is suspended.';

  @override
  String get agencySuspended => 'This agency is suspended.';

  @override
  String agencyInvites(String name) {
    return '$name invites you to join';
  }

  @override
  String agencyAsked(String name) {
    return 'You asked to join $name';
  }

  @override
  String get inviteNeedsHost => 'Apply as a host first. You can accept when you are approved.';

  @override
  String get paySoFar => 'Salary and bonus so far';

  @override
  String get payOfMonth => 'Salary and bonus of the month';

  @override
  String get dailyTarget => 'Daily target';

  @override
  String get weeklyTarget => 'Weekly target';

  @override
  String get nextBonus => 'Next bonus';

  @override
  String get allReached => 'All targets reached. Well done!';

  @override
  String get workNote =>
      'Mic time is added when you leave the mic. Salary and bonus are checked after the month ends and then added to your diamonds.';

  @override
  String get monthPay => 'Salary and bonus';

  @override
  String bonusDays(int days, int weeks) {
    return 'Target bonus ($days days, $weeks weeks)';
  }

  @override
  String get agencyBonus => 'Bonus from the agency';

  @override
  String get myTarget => 'My target';

  @override
  String get agencyTarget => 'Target of my agency';

  @override
  String planForHost(String n) {
    return 'Reach it in the month and your agency gives you $n of its commission on your gifts.';
  }

  @override
  String planShare(String n) {
    return 'Hosts who reach it get $n of the commission on their gifts';
  }

  @override
  String get planNoShare => 'No extra bonus from the agency.';

  @override
  String get salaryLevels => 'Salary levels';

  @override
  String get everyDay => 'Day by day';

  @override
  String get myAgency => 'My agency';

  @override
  String get noAgency => 'You are not in an agency. You can work without one.';

  @override
  String get joinAgency => 'Join';

  @override
  String get leaveAgencyTitle => 'Leave this agency?';

  @override
  String get leaveAgencyBody => 'To return, the agency must accept you again.';

  @override
  String get whatHostsEarn => 'What hosts can earn';

  @override
  String get targetHours => 'Hours on the mic in a month (0 for none)';

  @override
  String get targetDiamonds => 'Diamonds from gifts in a month (0 for none)';

  @override
  String shareLabel(String n) {
    return 'Bonus for the host: $n of the commission on their gifts';
  }

  @override
  String get agencyContact => 'WhatsApp number or email';

  @override
  String get givenToHosts => 'Bonus to your hosts';

  @override
  String get yourShare => 'Your share';

  @override
  String get agencyMonthTarget => 'Agency target of the month';

  @override
  String get targetRequired => 'Commission is paid only in months that reach the target.';

  @override
  String get inviteHost => 'Invite a host';

  @override
  String get targetForHosts => 'Target for my hosts';

  @override
  String get noPlan => 'You have not set a target for your hosts.';

  @override
  String planFrom(String month, String plan) {
    return 'From $month: $plan';
  }

  @override
  String get planNote =>
      'The bonus comes out of your commission, never out of the host\'s diamonds. A change starts next month, so your hosts keep this month\'s terms.';

  @override
  String planSaved(String month) {
    return 'Saved. It counts from $month.';
  }

  @override
  String get commissionRecords => 'Commission payments';

  @override
  String get wantsToJoin => 'Wants to join your agency';

  @override
  String get notHostYet => 'Wants to join. You can accept when Mehfil Live has approved them as a host.';

  @override
  String get hasLeft => 'Left';

  @override
  String get setTarget => 'Set target';

  @override
  String targetOf(String name) {
    return 'Target: $name';
  }

  @override
  String get targetNote => 'The host sees this target and the progress. Salary follows the rules of Mehfil Live.';

  @override
  String get playAdded => 'The coins are in your wallet.';

  @override
  String get playPending => 'Google Play is still waiting for your payment. The coins come as soon as it arrives.';

  @override
  String get playNote => 'You pay through Google Play. If Google returns your money, the coins are taken back.';

  @override
  String get errorPlay =>
      'Google Play could not be reached. A payment you made is safe and is checked again by itself.';

  @override
  String get errorPurchase => 'Google Play does not confirm this purchase.';

  @override
  String get errorOtherAccount =>
      'This purchase belongs to another account. Sign in with that account to get the coins.';

  @override
  String get sellerPanel => 'Seller Panel';

  @override
  String get sellerStock => 'Coins in my seller wallet';

  @override
  String get sellerSoldToday => 'Sold today';

  @override
  String get sellerSoldTotal => 'Sold in total';

  @override
  String get sellerRate => 'Selling rate';

  @override
  String get sellerSend => 'Send coins';

  @override
  String get sellerBuyerId => 'Customer\'s ID';

  @override
  String get sellerSendWarning => 'Take the money first and check the name. A sale cannot be undone.';

  @override
  String get sellerSent => 'Coins sent.';

  @override
  String get sellerStockShort => 'You do not have that many coins in stock.';

  @override
  String get sellerStockIn => 'Stock from the office';

  @override
  String get sellerStockOut => 'Stock taken back';

  @override
  String get sellerWaiting => 'Your application is being checked.';

  @override
  String get sellerSuspended => 'Your seller account is stopped.';

  @override
  String get sellerAbout =>
      'Sellers buy coins from us at a lower rate and sell them to customers. We check every application.';

  @override
  String get sellerBusiness => 'Business name';

  @override
  String get withdrawHow => 'Choose how to withdraw';

  @override
  String get officialWithdraw => 'Official withdrawal';

  @override
  String get officialNote => 'Our team checks the request, then sends the money.';

  @override
  String get sellerWithdraw => 'Coin seller withdrawal';

  @override
  String get sellerFast => 'Fast: paid as soon as the seller accepts';

  @override
  String get sellerPayouts => 'Customer withdrawals';

  @override
  String get sellerPaid => 'I have paid';

  @override
  String get sellerWaitCustomer => 'Waiting for the customer';

  @override
  String get sellerAcceptCoins =>
      'These coins leave your stock and reach the customer at once. The office pays you back in PKR.';

  @override
  String get sellerAcceptMoney =>
      'You send this amount from your own money. The office pays you back after the customer confirms.';

  @override
  String coinsPayout(String n) {
    return 'You get $n coins in your wallet as soon as the seller accepts.';
  }

  @override
  String officialDays(int from, int to) {
    return 'Takes $from to $to days';
  }

  @override
  String get luckyPlay => 'Lucky play';

  @override
  String luckyMine(String points) {
    return '$points lucky points';
  }

  @override
  String luckyPoints(String points) {
    return '$points points';
  }

  @override
  String luckyNext(String points, String name) {
    return '$points more points to unlock $name';
  }

  @override
  String get luckySend => 'Send a lucky gift';

  @override
  String get luckyClosed => 'Lucky gifts are closed at the moment.';

  @override
  String get luckyFree => 'Free box of the day';

  @override
  String get luckyChances => 'Chance of each result, for every lucky gift';

  @override
  String get luckyRule =>
      'Each lucky gift gives you its price ÷ 1,000, times the number drawn, in lucky points. Points are not coins. They cannot be spent, sent or withdrawn. They only unlock the rewards below.';

  @override
  String get luckyRewards => 'Rewards';

  @override
  String get luckyWinners => 'Big draws this week';

  @override
  String luckyWon(String points) {
    return 'You got $points lucky points';
  }

  @override
  String luckyUnlocked(String name) {
    return 'Unlocked: $name. It is in your bag.';
  }

  @override
  String get roomEarning => 'Room earning';

  @override
  String get roomToday => 'Today';

  @override
  String get roomAllTime => 'All time';

  @override
  String get roomEarningNote =>
      'The coins spent on gifts in this room. It is a total to look at, not a balance. A new day starts at midnight, Pakistan time.';

  @override
  String get roomTopSenders => 'Sent the most today';

  @override
  String get roomTopReceivers => 'Received the most today';

  @override
  String get roomNoGifts => 'No gifts yet today.';

  @override
  String get seatReceived => 'Gifts received here today';

  @override
  String get tabHot => 'Hot';

  @override
  String get tabStandard => 'Standard';

  @override
  String get tabPremium => 'Premium';

  @override
  String get tabLucky => 'Lucky';

  @override
  String get tabPrime => 'Prime Set';

  @override
  String get backpack => 'Backpack';

  @override
  String get allOnMic => 'All on mic';

  @override
  String comboTimes(int n) {
    return 'Combo ×$n';
  }

  @override
  String get comboAgain => 'Combo';

  @override
  String get primeBadgeNote => 'Sending a Prime gift gives you the Prime badge for 30 days.';

  @override
  String get primeBadgeWon => 'You now wear the Prime badge';

  @override
  String get gloryNote => 'These gifts are announced in every room.';

  @override
  String bannerIn(String room) {
    return 'in $room';
  }

  @override
  String goToRoom(String room) {
    return 'Go to the room $room?';
  }

  @override
  String get bagPlay => 'Your frames, entrances and badges. Tap one to wear it or take it off.';

  @override
  String get topLucky => 'Top Lucky';

  @override
  String get noteLucky => 'Ranked by the lucky points from lucky gifts. A new day starts at midnight, Pakistan time.';

  @override
  String get ruleLucky => 'Send lucky gifts. The lucky points you get count.';

  @override
  String get noteGlory =>
      'Ranked by the coins spent on Golden Glory gifts. A new week starts on Monday, Pakistan time.';

  @override
  String get ruleGlory => 'Send Golden Glory gifts. Every coin you spend on them counts.';

  @override
  String get luckyDaily => 'Today\'s lucky ranking';

  @override
  String get gloryRanking => 'Golden Glory ranking';

  @override
  String get topFamily => 'Top Family';

  @override
  String get topAgency => 'Top Agency';

  @override
  String get rankDaily => 'Daily';

  @override
  String get rankWeekly => 'Weekly';

  @override
  String get rankMonthly => 'Monthly';

  @override
  String get yesterday => 'Yesterday';

  @override
  String rankBadges(int days) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: 'The first three wear a badge for $days days. Rankings give fame, not coins.',
      one: 'The first three wear a badge for a day. Rankings give fame, not coins.',
    );
    return '$_temp0';
  }
}
